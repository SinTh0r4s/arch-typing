import type { Component } from '@arch-typing/schema';
import type { Contracts } from './closures.js';
import { compare } from './model.js';
import type { Scopes } from './scopes.js';

/**
 * Puts each component into the narrowest component of a wider scope that contains everything that uses it.
 * Without one, it stays at the top level. Returns the top level.
 */
export function nest(components: readonly Component[], { parents }: Contracts, scopes: Scopes): Component[] {
    const byId = new Map(components.map((component) => [component.id, component]));
    const valueOf = (component: Component) => scopes[component.scope]!;
    const usersOf = new Map(components.map(({ id }) => [id, new Set<Component>()]));
    for (const component of components) for (const { target } of component.uses) usersOf.get(target)!.add(component);
    for (const [id, contracts] of parents) {
        // Nobody creates this variant in the code, for example because a framework does. It stays with its contract.
        const users = usersOf.get(id)!;
        if (users.size === 0) for (const contract of contracts) users.add(byId.get(contract.id)!);
    }

    const parentOf = new Map<Component, Component>();
    /** From the outside in, ending with the component itself. */
    const pathOf = (component: Component): Component[] => {
        const parent = parentOf.get(component);
        return parent ? [...pathOf(parent), component] : [component];
    };

    // Wider scopes first, so that the place of every possible parent is already known.
    for (const component of [...components].sort((a, b) => valueOf(b) - valueOf(a) || compare(a.id, b.id))) {
        if (component.external) continue;
        const paths: Component[][] = [];
        const visited = new Set([component]);
        for (const current of visited) {
            const users = [...usersOf.get(current.id)!].filter((user) => user !== current);
            // Used from nowhere, so its place is the top level.
            if (users.length === 0) paths.push([]);
            for (const user of users) {
                // The place of a user with the same or a narrower scope depends on its own users.
                if (valueOf(user) > valueOf(component)) paths.push(pathOf(user));
                else visited.add(user);
            }
        }
        let parent: Component | undefined;
        for (const [depth, candidate] of (paths[0] ?? []).entries()) {
            if (!paths.every((path) => path[depth] === candidate)) break;
            parent = candidate;
        }
        if (parent) parentOf.set(component, parent);
    }

    const top: Component[] = [];
    for (const component of [...components].sort((a, b) => compare(a.id, b.id))) {
        (parentOf.get(component)?.components ?? top).push(component);
    }
    return top;
}
