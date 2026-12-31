import type { CodeReference } from '@arch-typing/schema';
import { type Node, type SourceFile, SyntaxKind } from 'typescript/ast';
import {
    isArrowFunction,
    isCallSignatureDeclaration,
    isClassDeclaration,
    isClassExpression,
    isConstructorDeclaration,
    isConstructSignatureDeclaration,
    isEnumDeclaration,
    isEnumMember,
    isFunctionDeclaration,
    isFunctionExpression,
    isFunctionTypeNode,
    isGetAccessorDeclaration,
    isIdentifier,
    isIndexSignatureDeclaration,
    isInterfaceDeclaration,
    isMethodDeclaration,
    isMethodSignatureDeclaration,
    isModuleDeclaration,
    isParameterDeclaration,
    isParenthesizedExpression,
    isPropertyDeclaration,
    isPropertySignatureDeclaration,
    isSetAccessorDeclaration,
    isSourceFile,
    isTypeAliasDeclaration,
    isTypeLiteralNode,
    isVariableDeclaration,
} from 'typescript/ast/is';
import type { Sources } from './sources.js';

export type DeclarationType = 'namespace' | 'class' | 'function' | 'property';

export interface Declared {
    id: string;
    type: DeclarationType;
    name: string;
    owner: Declared | undefined;
    /** Only on external declarations. */
    externalPackage: string | undefined;
}

/** Gives every declaration that becomes a fact its id. The id is the module path or package, then all names around it. */
export class Declarations {
    readonly #sources: Sources;
    readonly #known = new Map<Node, Declared | undefined>();
    /** The blocks that local declarations with the same id are in. */
    readonly #locals = new Map<string, Node[]>();

    constructor(sources: Sources) {
        this.#sources = sources;
    }

    /** The fact that a node declares, or undefined for everything that is not a fact, such as parameters. */
    get(start: Node): Declared | undefined {
        const node = canonical(start);
        if (!node) return undefined;
        if (!this.#known.has(node)) this.#known.set(node, this.#describe(node));
        return this.#known.get(node);
    }

    /** The closest declaration around a node, starting with the node itself. */
    enclosing(node: Node): Declared | undefined {
        for (let current: Node | undefined = node; current; current = current.parent) {
            const declared = this.get(current);
            if (declared) return declared;
        }
        return undefined;
    }

    reference(node: Node): CodeReference {
        const file = node.getSourceFile();
        const start = file.getLineAndCharacterOfPosition(node.getStart());
        const end = file.getLineAndCharacterOfPosition(node.getEnd());
        return {
            file: this.#sources.relative(file),
            startLine: start.line + 1,
            startColumn: start.character + 1,
            endLine: end.line + 1,
            endColumn: end.character + 1,
        };
    }

    #describe(node: Node): Declared | undefined {
        const type = typeOfDeclaration(node);
        if (!type) return undefined;
        const externalPackage = this.#sources.packageOf(node.getSourceFile());
        if (isSourceFile(node)) {
            if (externalPackage !== undefined) return undefined;
            const id = this.#sources.relative(node).replace(/(\.d)?\.[cm]?[jt]sx?$/, '');
            return { id, type, name: id.slice(id.lastIndexOf('/') + 1), owner: undefined, externalPackage };
        }

        const name = nameOf(node);
        // The constructor only declares the parameter, the property belongs to the class.
        const owner = this.enclosing(isParameterProperty(node) ? node.parent.parent : node.parent);
        const prefix = owner?.id ?? externalPackage;
        if (name === undefined || prefix === undefined) return undefined;
        let id = `${prefix}.${name}`;
        // In TypeScript, a type and a value can have the same name.
        if (type !== 'class' && hasTypeNextToIt(node, name)) id += '#value';
        if (owner?.type === 'function') {
            // Blocks of the same function can have local declarations with the same name.
            const blocks = this.#locals.get(id) ?? [];
            this.#locals.set(id, blocks);
            const block = isVariableDeclaration(node) ? node.parent.parent.parent : node.parent;
            if (!blocks.includes(block)) blocks.push(block);
            const index = blocks.indexOf(block);
            if (index > 0) id += `#${index + 1}`;
        }
        return { id, type, name, owner, externalPackage };
    }
}

/** A function that is assigned to a name is declared by that name. */
function canonical(node: Node): Node | undefined {
    if (isArrowFunction(node) || isFunctionExpression(node) || isClassExpression(node) || isFunctionTypeNode(node) || isTypeLiteralNode(node)) {
        let parent = node.parent;
        while (isParenthesizedExpression(parent)) parent = parent.parent;
        const isNamed =
            isTypeAliasDeclaration(parent) ? !isFunctionTypeNode(node)
            : isVariableDeclaration(parent) || isPropertyDeclaration(parent) || isPropertySignatureDeclaration(parent) ? !isTypeLiteralNode(node)
            : false;
        if (isNamed) return parent;
        return isClassExpression(node) ? node : undefined;
    }
    return node;
}

/** The function, class or function type behind a variable or property, if there is one. */
export function valueBehind(node: Node): Node | undefined {
    if (!isVariableDeclaration(node) && !isPropertyDeclaration(node) && !isPropertySignatureDeclaration(node)) return undefined;
    let value: Node | undefined = isPropertySignatureDeclaration(node) ? undefined : node.initializer;
    while (value && isParenthesizedExpression(value)) value = value.expression;
    if (value && (isArrowFunction(value) || isFunctionExpression(value) || isClassExpression(value))) return value;
    return node.type && isFunctionTypeNode(node.type) ? node.type : undefined;
}

function typeOfDeclaration(node: Node): DeclarationType | undefined {
    if (isSourceFile(node)) return 'namespace';
    if (isModuleDeclaration(node)) return node.name.getText() === 'global' ? undefined : 'namespace';
    if (
        isClassDeclaration(node) || isClassExpression(node) || isInterfaceDeclaration(node) ||
        isTypeAliasDeclaration(node) || isEnumDeclaration(node)
    ) return 'class';
    if (isVariableDeclaration(node) || isPropertyDeclaration(node) || isPropertySignatureDeclaration(node)) {
        if (isInAnonymousType(node)) return undefined;
        const value = valueBehind(node);
        if (value) return isClassExpression(value) ? 'class' : 'function';
        return isVariableDeclaration(node) && !isAtModuleLevel(node) ? undefined : 'property';
    }
    if (isFunctionDeclaration(node)) return 'function';
    if (
        isMethodDeclaration(node) || isMethodSignatureDeclaration(node) || isConstructorDeclaration(node) ||
        isCallSignatureDeclaration(node) || isConstructSignatureDeclaration(node)
    ) return isInAnonymousType(node) ? undefined : 'function';
    if (isGetAccessorDeclaration(node) || isSetAccessorDeclaration(node) || isIndexSignatureDeclaration(node)) {
        return isInAnonymousType(node) ? undefined : 'property';
    }
    if (isEnumMember(node)) return 'property';
    if (isParameterDeclaration(node)) return isParameterProperty(node) ? 'property' : undefined;
    return undefined;
}

/** `constructor(readonly name: string)` declares a parameter and a property at once. */
export function isParameterProperty(node: Node): boolean {
    return isParameterDeclaration(node) && isConstructorDeclaration(node.parent) && (node.modifiers?.length ?? 0) > 0;
}

/** Members of object literals and of types without a name are part of the declaration around them. */
function isInAnonymousType(node: Node): boolean {
    const { parent } = node;
    if (parent.kind === SyntaxKind.ObjectLiteralExpression) return true;
    return isTypeLiteralNode(parent) && canonical(parent) === undefined;
}

function isAtModuleLevel(node: Node): boolean {
    // Declaration, list, statement, then the module.
    const container = node.parent.parent?.parent;
    return container !== undefined && (isSourceFile(container) || container.kind === SyntaxKind.ModuleBlock);
}

function nameOf(node: Node): string | undefined {
    if (isConstructorDeclaration(node) || isConstructSignatureDeclaration(node)) return 'constructor';
    if (isCallSignatureDeclaration(node)) return '()';
    if (isIndexSignatureDeclaration(node)) return '[]';
    if (isParameterProperty(node) || isClassExpression(node) || 'name' in node) {
        const name = (node as { name?: Node }).name;
        if (!name) return isClassDeclaration(node) || isFunctionDeclaration(node) ? 'default' : '(anonymous class)';
        // Variables that take an object apart have no single name.
        if (name.kind === SyntaxKind.ObjectBindingPattern || name.kind === SyntaxKind.ArrayBindingPattern) return undefined;
        return name.getText().replace(/^(['"])(?:node:)?(.*)\1$/, '$2');
    }
    return undefined;
}

function hasTypeNextToIt(node: Node, name: string): boolean {
    const container = isVariableDeclaration(node) ? node.parent.parent.parent : node.parent;
    // All nodes share the same properties, so check the value and not whether it exists.
    const statements = (container as Partial<SourceFile> | undefined)?.statements ?? [];
    return statements.some(
        (statement) =>
            (isClassDeclaration(statement) || isInterfaceDeclaration(statement) || isTypeAliasDeclaration(statement) || isEnumDeclaration(statement)) &&
            statement.name !== undefined &&
            isIdentifier(statement.name) &&
            statement.name.text === name,
    );
}
