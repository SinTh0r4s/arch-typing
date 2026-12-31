import { compare } from './model.js';

/** Links from each node to others. Every node is a key. */
export type Graph = ReadonlyMap<string, ReadonlySet<string>>;

/** Groups of nodes that reach each other (Tarjan), each one before the groups that link to it. */
export function findCycles(graph: Graph): string[][] {
    const groups: string[][] = [];
    const indexes = new Map<string, number>();
    const lowest = new Map<string, number>();
    const stack: string[] = [];
    const onStack = new Set<string>();

    for (const start of graph.keys()) {
        if (indexes.has(start)) continue;
        // A list of open visits instead of recursion, because call depth is limited.
        const visits: { node: string; next: Iterator<string> }[] = [];
        const enter = (node: string) => {
            indexes.set(node, indexes.size);
            lowest.set(node, indexes.get(node)!);
            stack.push(node);
            onStack.add(node);
            visits.push({ node, next: (graph.get(node) ?? new Set<string>())[Symbol.iterator]() });
        };
        enter(start);
        while (visits.length > 0) {
            const { node, next } = visits.at(-1)!;
            const target = next.next();
            if (!target.done) {
                if (!indexes.has(target.value)) enter(target.value);
                else if (onStack.has(target.value)) {
                    lowest.set(node, Math.min(lowest.get(node)!, indexes.get(target.value)!));
                }
                continue;
            }
            visits.pop();
            const parent = visits.at(-1);
            if (parent) lowest.set(parent.node, Math.min(lowest.get(parent.node)!, lowest.get(node)!));
            if (lowest.get(node) !== indexes.get(node)) continue;
            const group = stack.splice(stack.indexOf(node));
            for (const member of group) onStack.delete(member);
            groups.push(group.sort(compare));
        }
    }
    return groups;
}

/**
 * Removes every link that a longer path makes unnecessary. Cycles are collapsed for this and restored
 * afterwards with all their links, so there is exactly one result.
 */
export function reduce(graph: Graph): { kept: Graph; trimmed: [string, string][] } {
    const groups = findCycles(graph);
    const groupOf = new Map(groups.flatMap((group, index) => group.map((node) => [node, index] as const)));
    const linksOf = groups.map((group, index) => {
        const targets = new Set(group.flatMap((node) => [...graph.get(node)!].map((target) => groupOf.get(target)!)));
        targets.delete(index);
        return targets;
    });

    // Groups come after everything they link to, so their targets are always complete here.
    const reachable: Set<number>[] = [];
    const unnecessary = linksOf.map((links) => {
        const further = new Set<number>();
        for (const link of links) for (const target of reachable[link]!) further.add(target);
        reachable.push(new Set([...links, ...further]));
        return further;
    });

    const kept = new Map<string, Set<string>>();
    const trimmed: [string, string][] = [];
    for (const [node, targets] of graph) {
        const group = groupOf.get(node)!;
        const remaining = new Set<string>();
        for (const target of targets) {
            if (unnecessary[group]!.has(groupOf.get(target)!)) trimmed.push([node, target]);
            else remaining.add(target);
        }
        kept.set(node, remaining);
    }
    return { kept, trimmed };
}

/** The same links in the other direction. */
export function reverse(graph: Graph): Map<string, Set<string>> {
    const reversed = new Map([...graph.keys()].map((node) => [node, new Set<string>()]));
    for (const [node, targets] of graph) for (const target of targets) reversed.get(target)?.add(node);
    return reversed;
}
