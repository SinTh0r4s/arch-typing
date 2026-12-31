import { NONE_TYPE, STANDARD_LIBRARY_PACKAGE, UNKNOWN_TYPE } from '@arch-typing/schema';
import { type Node, SyntaxKind, type TypeNode } from 'typescript/ast';
import {
    isArrayTypeNode,
    isExpressionWithTypeArguments,
    isIdentifier,
    isImportTypeNode,
    isLiteralTypeNode,
    isTupleTypeNode,
    isTypeParameterDeclaration,
    isTypeQueryNode,
    isTypeReferenceNode,
} from 'typescript/ast/is';
import { type Checker, type Symbol, SymbolFlags, type Type, TypeFlags } from 'typescript/sync';

const PRIMITIVE_NODES = new Map<SyntaxKind, string>([
    [SyntaxKind.StringKeyword, 'string'],
    [SyntaxKind.NumberKeyword, 'number'],
    [SyntaxKind.BooleanKeyword, 'boolean'],
    [SyntaxKind.BigIntKeyword, 'bigint'],
    [SyntaxKind.SymbolKeyword, 'symbol'],
    [SyntaxKind.ObjectKeyword, 'object'],
    [SyntaxKind.StringLiteral, 'string'],
    [SyntaxKind.NoSubstitutionTemplateLiteral, 'string'],
    [SyntaxKind.TemplateLiteralType, 'string'],
    [SyntaxKind.NumericLiteral, 'number'],
    [SyntaxKind.PrefixUnaryExpression, 'number'],
    [SyntaxKind.BigIntLiteral, 'bigint'],
    [SyntaxKind.TrueKeyword, 'boolean'],
    [SyntaxKind.FalseKeyword, 'boolean'],
    [SyntaxKind.TypePredicate, 'boolean'],
]);

const PRIMITIVE_TYPES: readonly [TypeFlags, string][] = [
    [TypeFlags.StringLike, 'string'],
    [TypeFlags.NumberLike, 'number'],
    [TypeFlags.BooleanLike, 'boolean'],
    [TypeFlags.BigIntLike, 'bigint'],
    [TypeFlags.ESSymbolLike, 'symbol'],
    [TypeFlags.NonPrimitive, 'object'],
];

/** Finds all types that a written or inferred type consists of. */
export class TypeCollector {
    readonly #checker: Checker;
    /** Returns the id of the class fact for a declaration, and makes sure that the fact exists. */
    readonly #classOf: (node: Node) => string | undefined;
    readonly #addPrimitive: (name: string) => string;

    constructor(checker: Checker, classOf: (node: Node) => string | undefined, addPrimitive: (name: string) => string) {
        this.#checker = checker;
        this.#classOf = classOf;
        this.#addPrimitive = addPrimitive;
    }

    /** Follows imports to the real symbol. */
    resolve(symbol: Symbol | undefined): Symbol | undefined {
        if (!symbol || !(symbol.flags & SymbolFlags.Alias)) return symbol;
        const target = this.#checker.getAliasedSymbol(symbol);
        return this.#checker.isUnknownSymbol(target) ? undefined : target;
    }

    /** Written types keep the names of aliases, so they are better than the types the compiler works with. */
    fromNode(node: TypeNode): string[] {
        const found = new Set<string>();
        this.#visitNode(node, found, new Set());
        return [...found].sort();
    }

    fromType(type: Type): string[] {
        const found = new Set<string>();
        this.#visitType(type, found, new Set());
        return [...found].sort();
    }

    #visitNode(node: Node, found: Set<string>, visited: Set<Node>): void {
        if (visited.has(node)) return;
        visited.add(node);
        const primitive = PRIMITIVE_NODES.get(node.kind);
        if (primitive !== undefined) found.add(this.#addPrimitive(primitive));

        switch (node.kind) {
            case SyntaxKind.AnyKeyword:
            case SyntaxKind.UnknownKeyword:
                found.add(UNKNOWN_TYPE);
                return;
            case SyntaxKind.VoidKeyword:
            case SyntaxKind.UndefinedKeyword:
            case SyntaxKind.NullKeyword:
            case SyntaxKind.NeverKeyword:
                found.add(NONE_TYPE);
                return;
        }
        if (isTypeReferenceNode(node) || isExpressionWithTypeArguments(node)) {
            const name = isTypeReferenceNode(node) ? node.typeName : node.expression;
            this.#visitSymbol(this.resolve(this.#checker.getSymbolAtLocation(name)), found, visited);
            for (const argument of node.typeArguments ?? []) this.#visitNode(argument, found, visited);
            return;
        }
        if (isTypeQueryNode(node) || isImportTypeNode(node) || node.kind === SyntaxKind.ThisType) {
            this.#visitType(this.#checker.getTypeFromTypeNode(node as TypeNode), found, new Set());
            return;
        }
        if (isArrayTypeNode(node) || isTupleTypeNode(node)) found.add(this.#addPrimitive('Array'));
        if (isLiteralTypeNode(node) || !isIdentifier(node)) node.forEachChild((child) => this.#visitNode(child, found, visited));
    }

    #visitSymbol(symbol: Symbol | undefined, found: Set<string>, visited: Set<Node>): void {
        let isKnown = false;
        for (const handle of symbol?.declarations ?? []) {
            const declaration = handle.resolve();
            if (!declaration) continue;
            if (isTypeParameterDeclaration(declaration)) {
                // For generics, the bound counts. Without one, anything can be used.
                if (declaration.constraint) this.#visitNode(declaration.constraint, found, visited);
                return;
            }
            const id = this.#classOf(declaration);
            if (id === undefined) continue;
            found.add(id);
            isKnown = true;
        }
        if (!isKnown) found.add(UNKNOWN_TYPE);
    }

    #visitType(type: Type, found: Set<string>, visited: Set<number>): void {
        if (visited.has(type.id)) return;
        visited.add(type.id);
        const { flags } = type;
        const alias = type.getAliasSymbol();
        if (alias) {
            const before = found.size;
            this.#visitSymbol(alias, found, new Set());
            for (const argument of type.getAliasTypeArguments()) this.#visitType(argument, found, visited);
            if (found.size > before) return;
        }
        if (flags & (TypeFlags.Any | TypeFlags.Unknown)) {
            found.add(UNKNOWN_TYPE);
            return;
        }
        if (flags & (TypeFlags.Void | TypeFlags.Undefined | TypeFlags.Null | TypeFlags.Never)) {
            found.add(NONE_TYPE);
            return;
        }
        if (type.isTypeParameter()) {
            const constraint = type.getConstraint();
            if (constraint) this.#visitType(constraint, found, visited);
            return;
        }
        const symbol = type.getSymbol();
        if (flags & TypeFlags.EnumLike && symbol) {
            // A single member of an enum stands for the enum.
            this.#visitSymbol(symbol.flags & SymbolFlags.EnumMember ? symbol.getParent() : symbol, found, new Set());
            return;
        }
        // An enum or boolean is also a union, so this comes after them.
        const primitive = PRIMITIVE_TYPES.find(([flag]) => flags & flag);
        if (primitive) {
            found.add(this.#addPrimitive(primitive[1]));
            return;
        }
        if (type.isUnionType() || type.isIntersectionType()) {
            for (const member of type.getTypes()) this.#visitType(member, found, visited);
            return;
        }
        if (!type.isObjectType()) {
            const constraint = this.#checker.getBaseConstraintOfType(type);
            if (constraint) this.#visitType(constraint, found, visited);
            return;
        }
        if (type.isTypeReference()) {
            if (type.isTupleType()) found.add(this.#addPrimitive('Array'));
            for (const argument of this.#checker.getTypeArguments(type)) this.#visitType(argument, found, visited);
        }
        if (type.isTupleType()) return;
        const declarations = symbol?.declarations.flatMap((handle) => handle.resolve() ?? []) ?? [];
        const ids = declarations.flatMap((declaration) => this.#classOf(declaration) ?? []);
        for (const id of ids) found.add(id);
        if (ids.length > 0) return;

        // A type without a name consists of the types of its parts.
        for (const signature of [...type.getCallSignatures(), ...type.getConstructSignatures()]) {
            for (const parameter of signature.getParameters()) this.#visitType(this.#checker.getTypeOfSymbol(parameter), found, visited);
            this.#visitType(signature.getReturnType(), found, visited);
        }
        for (const property of type.getProperties()) this.#visitType(this.#checker.getTypeOfSymbol(property), found, visited);
        for (const { valueType } of type.getIndexInfos()) {
            this.#visitType(valueType, found, visited);
        }
    }
}

export const primitiveId = (name: string) => `${STANDARD_LIBRARY_PACKAGE}.${name}`;
