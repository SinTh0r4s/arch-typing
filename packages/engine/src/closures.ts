import { findCycles, type Graph, reduce, reverse } from './graph.js';
import { type Model, type TypeNode, withSupertypes } from './model.js';

export type PromotionReason = 'shared signature' | 'shared implementation' | 'unreached';

/** Root types of declared contracts and their variants. */
export interface Contracts {
    origins: ReadonlyMap<string, 'contract' | 'variant'>;
    /** The declared contracts that a variant extends or implements. */
    parents: ReadonlyMap<string, readonly TypeNode[]>;
}

/** Step 1: every type that extends or implements a declared contract is a variant contract. */
export function findContracts(model: Model): Contracts {
    const origins = new Map<string, 'contract' | 'variant'>();
    const parents = new Map<string, TypeNode[]>();
    for (const type of model.types.values()) {
        if (type.contract) {
            origins.set(type.id, 'contract');
            continue;
        }
        const contracts = [...withSupertypes(type, model)].filter(({ contract }) => contract);
        if (contracts.length === 0) continue;
        origins.set(type.id, 'variant');
        parents.set(type.id, contracts);
    }
    return { origins, parents };
}

export interface Closures {
    /** The root type of the closure that each type belongs to. Roots belong to their own closure. */
    rootOf: ReadonlyMap<string, string>;
    /** From each root to the roots its closure reaches, before anything is trimmed. */
    links: Graph;
}

/**
 * Steps 2 to 4: builds all closures from signatures. Shared types are added to `promotions`.
 * A promotion that turns out to be needed by only one other promotion is absorbed by it.
 */
export function buildClosures(model: Model, contracts: Contracts, promotions: Map<string, PromotionReason>): Closures {
    for (;;) {
        /** Promotions that ended up inside another one, and that one. */
        const absorbedBy = new Map<string, string>();
        let search = searchClosures(model, contracts, promotions, absorbedBy);
        while (absorb(search.links, search.kept, promotions, absorbedBy)) {
            search = searchClosures(model, contracts, promotions, absorbedBy);
        }

        const { links, reachedBy } = search;
        const shared = [...reachedBy].filter(([, roots]) => roots.size > 1);
        if (shared.length === 0) {
            for (const id of absorbedBy.keys()) promotions.delete(id);
            const rootOf = new Map([...links.keys()].map((root) => [root, root]));
            for (const [type, [root]] of reachedBy) rootOf.set(type, root!);
            return { rootOf, links };
        }
        for (const [type] of shared) promotions.set(type, 'shared signature');
    }
}

/** Steps 2 and 3 for the current set of roots. */
function searchClosures(
    model: Model,
    { origins }: Contracts,
    promotions: ReadonlyMap<string, PromotionReason>,
    absorbedBy: ReadonlyMap<string, string>,
) {
    const roots = [...new Set([...origins.keys(), ...promotions.keys()])].filter((id) => !absorbedBy.has(id)).sort();
    const isRoot = new Set(roots);
    /** The root whose closure a type is known to be in, if it is a root or was absorbed. */
    const knownRoot = (id: string): string | undefined => {
        let current = id;
        for (let next = absorbedBy.get(current); next !== undefined; next = absorbedBy.get(current)) current = next;
        return isRoot.has(current) ? current : undefined;
    };

    const links = new Map<string, Set<string>>();
    const reached = new Map<string, Set<string>>();
    for (const root of roots) {
        const linked = new Set<string>();
        const visited = new Set([root]);
        for (const id of visited) {
            for (const type of model.types.get(id)!.exposedTypes) {
                const known = knownRoot(type);
                if (known === undefined || known === root) visited.add(type);
                else linked.add(known);
            }
        }
        visited.delete(root);
        links.set(root, linked);
        reached.set(root, visited);
    }

    const { kept, trimmed } = reduce(links);
    const reachedBy = new Map<string, Set<string>>();
    for (const [root, types] of reached) {
        for (const type of types) {
            const existing = reachedBy.get(type);
            if (existing) existing.add(root);
            else reachedBy.set(type, new Set([root]));
        }
    }
    for (const [from, to] of trimmed) {
        for (const type of reached.get(to)!) if (reached.get(from)!.has(type)) reachedBy.get(type)!.delete(from);
    }
    return { links, kept, reachedBy };
}

/** Finds promotions that are not needed any more because of others. Returns whether there were any. */
function absorb(
    links: Graph,
    kept: Graph,
    promotions: ReadonlyMap<string, PromotionReason>,
    absorbedBy: Map<string, string>,
): boolean {
    const isPromoted = (id: string) => promotions.get(id) === 'shared signature' && links.has(id);
    const before = absorbedBy.size;

    // Whoever reaches one type of a cycle reaches all of them, so they only need one closure.
    const promoted = new Map(
        [...links]
            .filter(([id]) => isPromoted(id))
            .map(([id, targets]) => [id, new Set([...targets].filter(isPromoted))]),
    );
    for (const [first, ...others] of findCycles(promoted)) for (const other of others) absorbedBy.set(other, first!);
    if (absorbedBy.size > before) return true;

    // All at once is safe: if the user is absorbed too, both end up in the same closure.
    for (const [id, users] of reverse(kept)) {
        const [user] = users;
        if (users.size !== 1 || !isPromoted(id) || !promotions.has(user!)) continue;
        absorbedBy.set(id, user!);
    }
    return absorbedBy.size > before;
}
