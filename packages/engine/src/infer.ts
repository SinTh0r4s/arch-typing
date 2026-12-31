import { buildClosures, type Contracts, findContracts, type PromotionReason } from './closures.js';
import type { Graph } from './graph.js';
import { selectPromotions, traceImplementations } from './implementations.js';
import type { Model } from './model.js';

export interface Inference {
    contracts: Contracts;
    promotions: ReadonlyMap<string, { reason: PromotionReason; usedBy: string[] }>;
    /** The root of the closure each type's signature is in. */
    closureOf: ReadonlyMap<string, string>;
    /** The root of the component each type's code is in. Contains every type of the code base. */
    componentOf: ReadonlyMap<string, string>;
}

/** Runs all six steps until nothing is promoted any more. */
export function infer(model: Model): Inference {
    const contracts = findContracts(model);
    const promotions = new Map<string, PromotionReason>();
    for (;;) {
        const { rootOf, links } = buildClosures(model, contracts, promotions);
        const open = [...model.types.values()].filter(({ id }) => !rootOf.has(id));
        const { hits, leadsTo } = traceImplementations(model, open, rootOf);

        const shared = new Set([...hits].filter(([, roots]) => roots.size > 1).map(([id]) => id));
        const unreached = new Set([...hits].filter(([, roots]) => roots.size === 0).map(([id]) => id));
        const next = [
            ...selectPromotions(shared, leadsTo).map((id) => [id, 'shared implementation'] as const),
            ...selectPromotions(unreached, leadsTo).map((id) => [id, 'unreached'] as const),
        ];
        if (next.length > 0) {
            for (const [id, reason] of next) promotions.set(id, reason);
            continue;
        }

        const componentOf = new Map(rootOf);
        for (const [id, [root]] of hits) componentOf.set(id, root!);
        return { contracts, promotions: explain(model, promotions, componentOf, links), closureOf: rootOf, componentOf };
    }
}

/** Finds who uses each promotion, once it is clear which code belongs where. */
function explain(
    model: Model,
    promotions: ReadonlyMap<string, PromotionReason>,
    componentOf: ReadonlyMap<string, string>,
    links: Graph,
) {
    const explained = new Map<string, { reason: PromotionReason; usedBy: string[] }>();
    for (const [id, reason] of promotions) {
        const users = new Set<string>();
        if (reason !== 'unreached') {
            for (const [root, targets] of links) if (targets.has(id)) users.add(root);
        }
        if (reason === 'shared implementation') {
            for (const root of traceImplementations(model, [model.types.get(id)!], componentOf).hits.get(id)!) users.add(root);
        }
        users.delete(id);
        explained.set(id, { reason, usedBy: [...users].sort() });
    }
    return explained;
}
