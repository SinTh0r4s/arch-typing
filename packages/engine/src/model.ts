import type {
    ClassFact,
    CodeReference,
    Contract,
    FactFile,
    FunctionFact,
    NamespaceFact,
    PropertyFact,
} from '@arch-typing/schema';

export type Member = FunctionFact | PropertyFact;
export type Declaration = NamespaceFact | ClassFact | Member;

/** A type of the code base itself. External types are only declarations with a package. */
export interface TypeNode {
    id: string;
    fact: ClassFact;
    contract: Contract | undefined;
    /** Functions and properties declared directly in the type, sorted by id. */
    members: Member[];
    /** Everything else declared anywhere inside, such as functions in functions. Nested types are types of their own. */
    inner: Member[];
    /** Types of the code base in the public signature. External types and reserved ids are not included. */
    exposedTypes: string[];
    supertypes: { id: string; reference: CodeReference | undefined }[];
    /** Direct subtypes in the code base. */
    subtypes: TypeNode[];
    /** The type this one is declared in. */
    enclosing: TypeNode | undefined;
}

export interface Usage {
    kind: 'call' | 'access';
    source: string;
    target: string;
    reference: CodeReference;
}

/** The facts, indexed for inference. Everything is sorted by id, so the order of the facts does not matter. */
export interface Model {
    declarations: ReadonlyMap<string, Declaration>;
    types: ReadonlyMap<string, TypeNode>;
    usages: readonly Usage[];
    /** The type whose code a declaration is part of: the type itself, or the closest one around it. */
    typeOf(declarationId: string): TypeNode | undefined;
    /** The package of an external declaration. */
    packageOf(declarationId: string): string | undefined;
    /** Ids of the declarations that call this one. */
    callersOf(declarationId: string): readonly string[];
}

export const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function buildModel({ facts }: FactFile): Model {
    const declarations = new Map<string, Declaration>();
    const usages: Usage[] = [];
    for (const fact of facts) {
        if (fact.type === 'supertype') continue;
        if (fact.type === 'call_dependency' || fact.type === 'access_dependency') {
            const { source, target, reference } = fact;
            usages.push({ kind: fact.type === 'call_dependency' ? 'call' : 'access', source, target, reference });
        } else if (!declarations.has(fact.id)) {
            declarations.set(fact.id, fact);
        }
    }
    const sorted = [...declarations.values()].sort((a, b) => compare(a.id, b.id));

    /** The declaration and everything around it, from the inside out. */
    function* around(id: string): Generator<Declaration> {
        const visited = new Set<string>();
        for (let next: string | undefined = id; next !== undefined && !visited.has(next); ) {
            visited.add(next);
            const declaration = declarations.get(next);
            if (!declaration) return;
            yield declaration;
            next = declaration.owner;
        }
    }

    const packages = new Map<string, string>();
    for (const { id } of sorted) {
        for (const { externalPackage } of around(id)) {
            if (externalPackage === undefined) continue;
            packages.set(id, externalPackage);
            break;
        }
    }
    const packageOf = (id: string) => packages.get(id);

    const types = new Map<string, TypeNode>();
    for (const fact of sorted) {
        if (fact.type !== 'class' || packageOf(fact.id) !== undefined) continue;
        types.set(fact.id, {
            id: fact.id,
            fact,
            contract: fact.contract,
            members: [],
            inner: [],
            exposedTypes: [],
            supertypes: [],
            subtypes: [],
            enclosing: undefined,
        });
    }

    const typesOf = new Map<string, TypeNode>();
    for (const { id } of sorted) {
        for (const declaration of around(id)) {
            if (declaration.type !== 'class') continue;
            const type = types.get(declaration.id);
            if (type) typesOf.set(id, type);
            break;
        }
    }
    const typeOf = (id: string) => typesOf.get(id);

    for (const fact of sorted) {
        const outer = fact.owner === undefined ? undefined : typeOf(fact.owner);
        if (fact.type === 'class') {
            const type = types.get(fact.id);
            if (type) type.enclosing = outer;
        } else if (fact.type !== 'namespace') {
            (fact.owner === outer?.id ? outer?.members : outer?.inner)?.push(fact);
        }
    }
    for (const fact of facts) {
        if (fact.type !== 'supertype') continue;
        const type = types.get(fact.subtype);
        if (!type || type.supertypes.some(({ id }) => id === fact.supertype)) continue;
        type.supertypes.push({ id: fact.supertype, reference: fact.reference });
        types.get(fact.supertype)?.subtypes.push(type);
    }
    for (const type of types.values()) {
        const exposed = new Set(type.members.filter(({ isPublic }) => isPublic).flatMap((member) => [...mentionedTypes(member)]));
        type.exposedTypes = [...exposed].filter((id) => types.has(id));
        type.supertypes.sort((a, b) => compare(a.id, b.id));
        type.subtypes.sort((a, b) => compare(a.id, b.id));
    }

    const callers = new Map<string, string[]>();
    for (const { kind, source, target } of usages) {
        if (kind !== 'call') continue;
        const list = callers.get(target);
        if (list) list.push(source);
        else callers.set(target, [source]);
    }

    return { declarations, types, usages, typeOf, packageOf, callersOf: (id) => callers.get(id) ?? [] };
}

/** The types a member mentions in its signature. */
export function mentionedTypes(member: Member): Set<string> {
    if (member.type === 'property') return new Set(member.types);
    return new Set([...member.parameters.flatMap(({ types }) => types), ...member.returnTypes]);
}

/** The type and everything it extends or implements in the code base, directly or not. */
export function withSupertypes(type: TypeNode, model: Model): Set<TypeNode> {
    const all = new Set([type]);
    for (const { supertypes } of all) {
        for (const { id } of supertypes) {
            const supertype = model.types.get(id);
            if (supertype) all.add(supertype);
        }
    }
    return all;
}
