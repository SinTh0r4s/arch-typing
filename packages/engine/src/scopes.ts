import type { Model } from './model.js';

/** Scope names and the integers that order them. */
export type Scopes = Readonly<Record<string, number>>;

export const DEFAULT_SCOPES: Scopes = { developer: 10, team: 20, system: 30 };

/** Without a value, there is no way to tell where a scope belongs. */
export function checkScopes(model: Model, scopes: Scopes): void {
    for (const { id, contract } of model.types.values()) {
        if (contract && !Object.hasOwn(scopes, contract.scope)) {
            const known = Object.keys(scopes).join(', ');
            throw new Error(`The contract of ${id} has the scope "${contract.scope}", which has no value. Known scopes: ${known}.`);
        }
    }
}

export function widest(scopes: Scopes): string {
    return pick(Object.keys(scopes), scopes, 1)!;
}

export function highest(names: Iterable<string>, scopes: Scopes): string | undefined {
    return pick(names, scopes, 1);
}

export function lowest(names: Iterable<string>, scopes: Scopes): string | undefined {
    return pick(names, scopes, -1);
}

function pick(names: Iterable<string>, scopes: Scopes, direction: 1 | -1): string | undefined {
    let best: string | undefined;
    for (const name of names) {
        if (best === undefined || (scopes[name]! - scopes[best]!) * direction > 0) best = name;
    }
    return best;
}
