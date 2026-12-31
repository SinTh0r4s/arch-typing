import { findCycles, reverse } from './graph.js';
import { compare, type Model, type TypeNode } from './model.js';

/**
 * Step 5: finds the closures that each of the given types is used by. The search starts at the constructors and
 * walks up the call tree until it is in code that belongs to a closure.
 */
export function traceImplementations(
    model: Model,
    types: readonly TypeNode[],
    rootOf: ReadonlyMap<string, string>,
): { hits: Map<string, Set<string>>; leadsTo: Map<string, Set<string>> } {
    const traced = new Set(types.map(({ id }) => id));
    const hits = new Map<string, Set<string>>();
    /** From a type to the given types that depend on it for their hits. */
    const dependsOn = new Map<string, Set<string>>();
    /** Types whose constructors led nowhere. They take over the hits of the types they depend on. */
    const undecided: TypeNode[] = [];

    for (const type of types) {
        const found = new Set<string>();
        const through = new Set<string>();
        const visited = new Set<string>();
        const walkUp = (starts: readonly string[]) => {
            const queue = new Set(starts);
            const step = (id: string) => {
                const owner = model.typeOf(id);
                const root = owner && !traced.has(owner.id) ? rootOf.get(owner.id) : undefined;
                if (root !== undefined) found.add(root);
                else {
                    if (owner && owner !== type) through.add(owner.id);
                    queue.add(id);
                }
            };
            for (const id of queue) {
                if (visited.has(id)) continue;
                visited.add(id);
                model.callersOf(id).forEach(step);
                // Code in a nested function runs as part of the function around it.
                const around = model.declarations.get(id)?.owner;
                if (around !== undefined && model.declarations.get(around)?.type === 'function') step(around);
            }
        };

        const functions = type.members.filter((member) => member.type === 'function');
        walkUp(functions.filter(({ isConstructor }) => isConstructor).map(({ id }) => id));
        if (found.size === 0) {
            walkUp(functions.map(({ id }) => id));
            for (const { id } of type.subtypes) {
                const root = traced.has(id) ? undefined : rootOf.get(id);
                if (root !== undefined) found.add(root);
                else through.add(id);
            }
            if (found.size === 0 && type.enclosing) {
                const { id } = type.enclosing;
                const root = traced.has(id) ? undefined : rootOf.get(id);
                if (root !== undefined) found.add(root);
                else through.add(id);
            }
            undecided.push(type);
        }
        hits.set(type.id, found);
        dependsOn.set(type.id, through);
    }

    for (let changed = true; changed; ) {
        changed = false;
        for (const { id } of undecided) {
            const own = hits.get(id)!;
            const before = own.size;
            for (const other of dependsOn.get(id)!) for (const root of hits.get(other) ?? []) own.add(root);
            changed ||= own.size > before;
        }
    }

    for (const others of dependsOn.values()) for (const id of others) if (!traced.has(id)) others.delete(id);
    return { hits, leadsTo: reverse(dependsOn) };
}

/**
 * Step 6: the types to promote now. If one of them is used through another, the other one goes first,
 * because it may turn out that only that one needs the type.
 */
export function selectPromotions(candidates: ReadonlySet<string>, leadsTo: ReadonlyMap<string, ReadonlySet<string>>): string[] {
    const groups = findCycles(leadsTo);
    const waiting = new Set<string>();
    const selected: string[] = [];
    // Types come before the ones that lead to them, so go through them backwards.
    for (const group of groups.reverse()) {
        const isWaiting = group.some((id) => waiting.has(id));
        const own = group.filter((id) => candidates.has(id));
        if (!isWaiting && own.length > 0) selected.push(own[0]!);
        if (isWaiting || own.length > 0) {
            for (const id of group) for (const target of leadsTo.get(id)!) waiting.add(target);
        }
    }
    return selected.sort(compare);
}
