import type { ClassFact, Fact, FunctionFact, PropertyFact } from '@arch-typing/schema';
import {
    type CallExpression,
    type JsxOpeningElement,
    type JsxSelfClosingElement,
    ModifierFlags,
    type NewExpression,
    type Node,
    SyntaxKind,
    type TaggedTemplateExpression,
    type TypeNode,
} from 'typescript/ast';
import {
    isBindingElement,
    isCallExpression,
    isClassDeclaration,
    isClassExpression,
    isClassStaticBlockDeclaration,
    isConstructorDeclaration,
    isDecorator,
    isExportDeclaration,
    isHeritageClause,
    isIdentifier,
    isImportDeclaration,
    isImportEqualsDeclaration,
    isInterfaceDeclaration,
    isJsxOpeningElement,
    isJsxSelfClosingElement,
    isMetaProperty,
    isNewExpression,
    isObjectBindingPattern,
    isObjectLiteralExpression,
    isParameterDeclaration,
    isPrivateIdentifier,
    isPropertyAccessExpression,
    isPropertyAssignment,
    isPropertyDeclaration,
    isQualifiedName,
    isShorthandPropertyAssignment,
    isTaggedTemplateExpression,
    isTypeAliasDeclaration,
    isTypeLiteralNode,
    isTypeNode,
    isVariableDeclaration,
} from 'typescript/ast/is';
import { type Checker, type Symbol, SymbolFlags, type Type } from 'typescript/sync';
import { ContractReader } from './contracts.js';
import { type Declarations, type Declared, valueBehind } from './declarations.js';
import type { Sources } from './sources.js';
import { primitiveId, TypeCollector } from './types.js';

/** Members that a type gets without writing them down. */
const CONSTRUCTOR = 'constructor';
const OBJECT_LITERAL = '{}';

export class FactCollector {
    readonly #checker: Checker;
    readonly #sources: Sources;
    readonly #declarations: Declarations;
    readonly #types: TypeCollector;
    readonly #contracts: ContractReader;
    readonly #facts = new Map<string, ClassFact | FunctionFact | PropertyFact | (Fact & { type: 'namespace' })>();
    readonly #relations: Fact[] = [];

    constructor(checker: Checker, sources: Sources, declarations: Declarations) {
        this.#checker = checker;
        this.#sources = sources;
        this.#declarations = declarations;
        this.#types = new TypeCollector(checker, (node) => this.#classOf(node), (name) => this.#addPrimitive(name));
        this.#contracts = new ContractReader(sources, (node) => this.#symbolAt(node));
    }

    collect(): Fact[] {
        const files = this.#sources.projectFiles();
        for (const file of files) this.#declare(file);
        for (const file of files) this.#findUsages(file, this.#declarations.get(file)!.id);
        return [...this.#facts.values(), ...this.#relations];
    }

    // Declarations

    #declare(node: Node): void {
        const declared = this.#declarations.get(node);
        // Functions behind a name lead to the declaration of the name, which was handled before them.
        if (declared && !this.#isBehindName(node)) this.#addFact(node, declared);
        node.forEachChild((child) => this.#declare(child));
    }

    #isBehindName(node: Node): boolean {
        const { parent } = node;
        return (parent !== undefined && valueBehind(parent) === node) || isTypeLiteralNode(node);
    }

    #addFact(node: Node, declared: Declared): void {
        const { id, type, name, owner } = declared;
        const base = {
            id,
            ...(owner && { owner: owner.id }),
            name,
            isPublic: isPublic(node, declared),
            reference: this.#declarations.reference(node),
        };
        switch (type) {
            case 'namespace':
                if (!this.#facts.has(id)) this.#facts.set(id, { type, ...base });
                return;
            case 'class':
                this.#addClass(node, base);
                return;
            case 'function':
                this.#addFunction(node, base);
                return;
            case 'property': {
                const { types, typeStr } = this.#typeOf(node, (node as { type?: TypeNode }).type);
                const existing = this.#facts.get(id);
                // A getter and its setter are one property.
                if (existing?.type === 'property') existing.types = union(existing.types, types);
                else {
                    const isStatic = (modifierFlags(node) & ModifierFlags.Static) !== 0;
                    this.#facts.set(id, { type, ...base, types, typeStr, ...(isStatic && { isStatic }) });
                }
                return;
            }
        }
    }

    #addClass(node: Node, base: Omit<ClassFact, 'type'>): void {
        const contract = this.#contracts.read(node);
        const aliasOf = isTypeAliasDeclaration(node) && !isTypeLiteralNode(node.type) ? this.#types.fromNode(node.type) : undefined;
        const existing = this.#facts.get(base.id);
        // Interfaces can be declared in several parts.
        if (existing?.type === 'class') {
            if (contract) existing.contract ??= contract;
            existing.isPublic ||= base.isPublic;
        } else {
            this.#facts.set(base.id, { type: 'class', ...base, ...(contract && { contract }), ...(aliasOf && { aliasOf }) });
        }

        const definition = valueBehind(node) ?? node;
        const heritage = 'heritageClauses' in definition ? (definition.heritageClauses as readonly Node[] | undefined) : undefined;
        for (const clause of heritage ?? []) {
            if (!isHeritageClause(clause)) continue;
            for (const written of clause.types) {
                for (const supertype of this.#classesOf(this.#checker.getTypeAtLocation(written))) {
                    this.#relations.push({ type: 'supertype', subtype: base.id, supertype, reference: this.#declarations.reference(written) });
                }
            }
        }
        if ((isClassDeclaration(definition) || isClassExpression(definition)) && !definition.members.some(isConstructorDeclaration)) {
            const id = this.#addImplicitConstructor(base, CONSTRUCTOR, true);
            // It calls the constructor of the base class.
            for (const target of this.#baseConstructors(definition)) {
                this.#relations.push({ type: 'call_dependency', source: id, target, reference: base.reference! });
            }
        }
    }

    #addImplicitConstructor({ id: owner, reference }: Pick<ClassFact, 'id' | 'reference'>, name: string, isPublic: boolean): string {
        const id = `${owner}.${name}`;
        if (!this.#facts.has(id)) {
            this.#facts.set(id, {
                type: 'function', id, owner, name, isPublic, parameters: [], returnTypes: [owner], returnTypeStr: this.#facts.get(owner)!.name,
                isConstructor: true, ...(reference && { reference }),
            });
        }
        return id;
    }

    #addFunction(node: Node, base: Omit<FunctionFact, 'type' | 'parameters' | 'returnTypes' | 'returnTypeStr' | 'isConstructor'>): void {
        const definition = (valueBehind(node) ?? node) as Node & { parameters?: readonly Node[]; type?: TypeNode };
        const isConstructor = base.name === CONSTRUCTOR && !isInterfaceDeclaration(node.parent);
        const parameters = (definition.parameters ?? []).filter(isParameterDeclaration).map((parameter) => ({
            name: parameter.name.getText(),
            ...this.#typeOf(parameter, parameter.type),
        }));
        const flags = modifierFlags(definition) | modifierFlags(node);
        const result = isConstructor
            ? { types: [base.owner!], typeStr: this.#facts.get(base.owner!)!.name }
            : this.#describe(definition.type, () => this.#checker.getSignatureFromDeclaration(definition).getReturnType(), definition);

        const existing = this.#facts.get(base.id);
        if (existing?.type === 'function') {
            // Overloads share one implementation, so they are one function that accepts what any of them does.
            for (const [index, { name, types, typeStr }] of parameters.entries()) {
                const before = existing.parameters[index];
                if (before) {
                    before.types = union(before.types, types);
                    before.typeStr = joinTexts(before.typeStr, typeStr);
                } else existing.parameters.push({ name, types, typeStr });
            }
            existing.returnTypes = union(existing.returnTypes, result.types);
            existing.returnTypeStr = joinTexts(existing.returnTypeStr, result.typeStr);
            existing.isPublic ||= base.isPublic;
            return;
        }
        this.#facts.set(base.id, {
            type: 'function', ...base, parameters, returnTypes: result.types, returnTypeStr: result.typeStr, isConstructor,
            ...(flags & ModifierFlags.Static && { isStatic: true }),
            ...(flags & ModifierFlags.Async && { isAsync: true }),
        });
    }

    #typeOf(node: Node, written: TypeNode | undefined) {
        return this.#describe(written, () => this.#checker.getTypeAtLocation((node as { name?: Node }).name ?? node), node);
    }

    #describe(written: TypeNode | undefined, infer: () => Type, node: Node): { types: string[]; typeStr: string } {
        if (written) return { types: this.#types.fromNode(written), typeStr: written.getText() };
        const type = infer();
        return { types: this.#types.fromType(type), typeStr: this.#checker.typeToString(type, node) };
    }

    // Declarations outside of the project. They become facts when they are used.

    /** The id of a declaration that is a fact, also of external ones. */
    #use(node: Node): Declared | undefined {
        const declared = this.#declarations.get(node);
        if (declared?.externalPackage !== undefined) this.#addExternal(node, declared);
        return declared;
    }

    #addExternal(node: Node, { id, type, name, owner, externalPackage }: Declared): void {
        if (this.#facts.has(id) || type === 'namespace') return;
        // Only the text of external signatures is kept. Following their types would pull in whole libraries.
        const base = { id, ...(owner?.type === 'class' && { owner: owner.id }), name, isPublic: true, externalPackage: externalPackage! };
        const { parameters, type: written } = (valueBehind(node) ?? node) as Node & { parameters?: readonly Node[]; type?: TypeNode };
        const typeStr = written?.getText() ?? '';
        if (type === 'class') this.#facts.set(id, { type, ...base });
        if (type === 'property') this.#facts.set(id, { type, ...base, types: [], typeStr });
        if (type === 'function') {
            this.#facts.set(id, {
                type, ...base, returnTypes: [], returnTypeStr: typeStr, isConstructor: false,
                parameters: (parameters ?? []).filter(isParameterDeclaration).map((parameter) => ({
                    name: parameter.name.getText(), types: [], typeStr: parameter.type?.getText() ?? '',
                })),
            });
        }
        if (owner?.type === 'class') this.#addExternal(node.parent, owner);
    }

    #addPrimitive(name: string): string {
        const id = primitiveId(name);
        if (!this.#facts.has(id)) this.#facts.set(id, { type: 'class', id, name, isPublic: true, externalPackage: 'stdlib' });
        return id;
    }

    #classOf(node: Node): string | undefined {
        // Library types such as `Map` also declare a value with the same name, which is not used here.
        return this.#declarations.get(node)?.type === 'class' ? this.#use(node)?.id : undefined;
    }

    #declarationsOf(symbol: Symbol | undefined): Node[] {
        return (symbol?.declarations ?? []).flatMap((handle) => handle.resolve() ?? []);
    }

    /** The class facts that a type directly stands for, without type arguments. */
    #classesOf(type: Type): string[] {
        if (type.isUnionType() || type.isIntersectionType()) return [...new Set(type.getTypes().flatMap((member) => this.#classesOf(member)))];
        return [...new Set(this.#declarationsOf(type.getSymbol()).flatMap((node) => this.#classOf(node) ?? []))];
    }

    // Usages

    #symbolAt(node: Node): Symbol | undefined {
        return this.#types.resolve(this.#checker.getSymbolAtLocation(node));
    }

    /** `source` is the declaration whose body the node is in. */
    #findUsages(node: Node, source: string): void {
        // Types are part of signatures, and imports are only names.
        if (isTypeNode(node) || isImportDeclaration(node) || isExportDeclaration(node) || isImportEqualsDeclaration(node)) return;
        if (isInterfaceDeclaration(node) || isTypeAliasDeclaration(node)) return;
        if (isDecorator(node) && this.#contracts.decoratorName(node) !== undefined) return;

        if (isCallExpression(node) || isNewExpression(node) || isTaggedTemplateExpression(node) || isJsxOpeningElement(node) || isJsxSelfClosingElement(node)) {
            this.#addCall(node, source);
        } else if (isObjectLiteralExpression(node)) this.#addObjectLiteral(node, source);
        else if (isIdentifier(node) || isPrivateIdentifier(node)) this.#addAccess(node, source);
        else if (isBindingElement(node) && isObjectBindingPattern(node.parent)) this.#addDestructuring(node, source);

        node.forEachChild((child) => this.#findUsages(child, this.#sourceOf(child, node, source)));
    }

    #sourceOf(child: Node, parent: Node, source: string): string {
        if (isPropertyDeclaration(parent) && child === parent.initializer) {
            // Fields get their value when the constructor runs.
            const owner = this.#declarations.enclosing(parent.parent)!;
            if (valueBehind(parent)) return this.#declarations.get(parent)?.id ?? source;
            return modifierFlags(parent) & ModifierFlags.Static ? owner.id : `${owner.id}.${CONSTRUCTOR}`;
        }
        if (isClassStaticBlockDeclaration(child)) return this.#declarations.enclosing(parent)?.id ?? source;
        // The value of a variable is computed by the code around it.
        const declared = this.#declarations.get(child);
        if (!declared || (declared.type === 'property' && !hasBody(child))) return source;
        return declared.id;
    }

    #addCall(
        node: CallExpression | NewExpression | TaggedTemplateExpression | JsxOpeningElement | JsxSelfClosingElement,
        source: string,
    ): void {
        const reference = this.#declarations.reference(node);
        const targets = new Set<string>();
        if (isNewExpression(node)) {
            for (const id of this.#classesOf(this.#checker.getTypeAtLocation(node))) targets.add(this.#constructorOf(id));
        } else if (isCallExpression(node) && node.expression.kind === SyntaxKind.SuperKeyword) {
            for (const id of this.#baseConstructors(classAround(node))) targets.add(id);
        } else {
            const signature = this.#checker.getResolvedSignature(node);
            const declaration = this.#checker.isUnknownSignature(signature) ? undefined : signature.declaration?.resolve();
            const callee = isCallExpression(node) ? node.expression : isTaggedTemplateExpression(node) ? node.tag : node.tagName;
            const nodes = declaration && this.#declarations.get(declaration) ? [declaration] : this.#declarationsOf(this.#symbolAt(nameOfCallee(callee)));
            for (const target of nodes) {
                const declared = this.#use(target);
                if (declared && declared.type !== 'namespace') targets.add(declared.type === 'class' ? this.#constructorOf(declared.id) : declared.id);
            }
        }
        for (const target of targets) this.#relations.push({ type: 'call_dependency', source, target, reference });
    }

    /** An object literal creates the type that is expected at its place, like a constructor would. */
    #addObjectLiteral(node: Node, source: string): void {
        if (!isObjectLiteralExpression(node)) return;
        const expected = this.#checker.getContextualType(node);
        if (!expected) return;
        const candidates = expected.isUnionType() ? expected.getTypes() : [expected];
        const literal = candidates.length > 1 ? this.#checker.getTypeAtLocation(node) : undefined;
        for (const candidate of candidates) {
            const ids = this.#classesOf(candidate).filter((id) => !this.#facts.get(id)?.externalPackage);
            if (ids.length === 0 || (literal && !this.#checker.isTypeAssignableTo(literal, candidate))) continue;
            for (const id of ids) {
                const type = this.#facts.get(id);
                if (type?.type !== 'class') continue;
                const target = this.#addImplicitConstructor(type, OBJECT_LITERAL, false);
                this.#relations.push({ type: 'call_dependency', source, target, reference: this.#declarations.reference(node) });
            }
        }
    }

    #constructorOf(classId: string): string {
        const id = `${classId}.${CONSTRUCTOR}`;
        return this.#facts.has(id) ? id : classId;
    }

    #baseConstructors(node: Node | undefined): string[] {
        const heritage = node && 'heritageClauses' in node ? (node.heritageClauses as readonly Node[] | undefined) : undefined;
        for (const clause of heritage ?? []) {
            if (!isHeritageClause(clause) || clause.token !== SyntaxKind.ExtendsKeyword) continue;
            return clause.types.flatMap((base) => this.#classesOf(this.#checker.getTypeAtLocation(base))).map((id) => {
                // The base class can come later in the files, so its constructor may have no fact yet.
                return this.#facts.get(id)?.externalPackage ? id : `${id}.${CONSTRUCTOR}`;
            });
        }
        return [];
    }

    #addAccess(node: Node, source: string): void {
        if (!isUse(node)) return;
        const symbol = isShorthandPropertyAssignment(node.parent)
            ? this.#types.resolve(this.#checker.getShorthandAssignmentValueSymbol(node.parent))
            : this.#symbolAt(node);
        // Local variables and parameters are not facts.
        if (!symbol) return;
        const isQualifier = isPropertyAccessExpression(node.parent) && node.parent.expression === node;
        this.#addAccesses(this.#declarationsOf(symbol), node, source, isQualifier);
    }

    #addDestructuring(node: Node, source: string): void {
        if (!isBindingElement(node)) return;
        const name = node.propertyName ?? node.name;
        if (!name || !isIdentifier(name) || node.dotDotDotToken) return;
        const property = this.#checker.getPropertyOfType(this.#checker.getTypeAtLocation(node.parent), name.text);
        this.#addAccesses(this.#declarationsOf(property), name, source, false);
    }

    #addAccesses(declarations: readonly Node[], node: Node, source: string, isQualifier: boolean): void {
        const targets = new Set<string>();
        for (const declaration of declarations) {
            const declared = this.#use(declaration);
            // In `Type.member`, only the member is accessed.
            if (declared && declared.type !== 'namespace' && !(isQualifier && declared.type === 'class')) targets.add(declared.id);
        }
        for (const target of targets) {
            this.#relations.push({ type: 'access_dependency', source, target, reference: this.#declarations.reference(node) });
        }
    }
}

const union = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])].sort();

const joinTexts = (a: string, b: string) => (a.split(' | ').includes(b) || a === b ? a : `${a} | ${b}`);

const modifierFlags = (node: Node) => (node as { modifierFlags?: ModifierFlags }).modifierFlags ?? ModifierFlags.None;

function isPublic(node: Node, { owner }: Declared): boolean {
    if (owner?.type === 'class') {
        const name = (node as { name?: Node }).name;
        return !(modifierFlags(node) & (ModifierFlags.Private | ModifierFlags.Protected)) && !(name && isPrivateIdentifier(name));
    }
    if (owner?.type !== 'namespace') return !owner;
    // `export` is on the statement around a variable.
    const statement = isVariableDeclaration(node) ? node.parent.parent : node;
    return (modifierFlags(statement) & ModifierFlags.Export) !== 0;
}

/** Getters, setters and named functions have code of their own. */
function hasBody(node: Node): boolean {
    return 'body' in node && node.body !== undefined;
}

function classAround(node: Node): Node | undefined {
    let current: Node | undefined = node;
    while (current && !isClassDeclaration(current) && !isClassExpression(current)) current = current.parent;
    return current;
}

function nameOfCallee(node: Node): Node {
    return isPropertyAccessExpression(node) ? node.name : node;
}

/** Whether a name uses something, rather than declaring it or being called. Calls are handled on their own. */
function isUse(node: Node): boolean {
    const { parent } = node;
    if (isPropertyAccessExpression(parent)) {
        if (parent.name !== node) return true;
        return !isCallee(parent);
    }
    if (isShorthandPropertyAssignment(parent)) return parent.name === node;
    if (isPropertyAssignment(parent)) return parent.initializer === node;
    if (isBindingElement(parent)) return parent.initializer === node;
    if (isQualifiedName(parent) || isMetaProperty(parent)) return false;
    if ('name' in parent && parent.name === node) return false;
    if ('label' in parent && parent.label === node) return false;
    return !isCallee(node);
}

function isCallee(node: Node): boolean {
    const { parent } = node;
    if (isCallExpression(parent) || isNewExpression(parent)) return parent.expression === node;
    if (isTaggedTemplateExpression(parent)) return parent.tag === node;
    return 'tagName' in parent && parent.tagName === node;
}
