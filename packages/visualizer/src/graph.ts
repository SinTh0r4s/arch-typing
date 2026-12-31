import {
    type Component,
    type ComponentDocument,
    STANDARD_LIBRARY_PACKAGE,
    type Use,
} from '@arch-typing/schema';

export interface Filters {
    ambient: boolean;
    packages: boolean;
    standardLibrary: boolean;
}

export interface GraphNode {
    /** The component's id. The interface box inside an expanded component adds a suffix. */
    id: string;
    component: Component;
    /**
     * - `component`: a closed component
     * - `group`: an expanded component, drawn around its inner components
     * - `interface`: the component itself, drawn inside its own group
     */
    type: 'component' | 'group' | 'interface';
    /** Only filled on groups. */
    children: GraphNode[];
}

export interface GraphEdge {
    id: string;
    source: string;
    target: string;
    /** Every place in the code that this arrow stands for. */
    uses: Use[];
}

export interface Graph {
    nodes: GraphNode[];
    edges: GraphEdge[];
}

export const interfaceId = (componentId: string) => `${componentId}::interface`;

export function isShown(component: Component, filters: Filters): boolean {
    if (component.kind === 'ambient') return filters.ambient;
    if (component.id === STANDARD_LIBRARY_PACKAGE) return filters.standardLibrary;
    return !component.external || filters.packages;
}

export function* walk(components: readonly Component[]): Generator<Component> {
    for (const component of components) {
        yield component;
        yield* walk(component.components);
    }
}

export const kindOf = (component: Component) => (component.external ? 'package' : (component.kind ?? 'service'));

export function describe(component: Component): string {
    const parts = [kindOf(component)];
    if (!component.external) parts.push(component.scope);
    if (component.internal) parts.push('internal');
    if (component.origin === 'variant' || component.origin === 'promoted') parts.push(component.origin);
    return parts.join(' · ');
}

/**
 * Turns the document into what is visible right now. Uses of components inside a closed one are drawn
 * from and to the closed one, and all uses between the same two boxes share one arrow.
 */
export function buildGraph(document: ComponentDocument, expanded: ReadonlySet<string>, filters: Filters): Graph {
    const boxOf = new Map<string, string>();

    function build(component: Component): GraphNode {
        const inner = component.components.filter((child) => isShown(child, filters));
        if (!expanded.has(component.id) || inner.length === 0) {
            for (const hidden of walk([component])) {
                if (isShown(hidden, filters)) boxOf.set(hidden.id, component.id);
            }
            return { id: component.id, component, type: 'component', children: [] };
        }
        boxOf.set(component.id, interfaceId(component.id));
        const self: GraphNode = { id: interfaceId(component.id), component, type: 'interface', children: [] };
        return { id: component.id, component, type: 'group', children: [self, ...inner.map(build)] };
    }

    const nodes = document.components.filter((component) => isShown(component, filters)).map(build);

    const edges = new Map<string, GraphEdge>();
    for (const component of walk(document.components)) {
        const source = boxOf.get(component.id);
        if (source === undefined) continue;
        for (const use of component.uses) {
            const target = boxOf.get(use.target);
            if (target === undefined || target === source) continue;
            const id = `${source} -> ${target}`;
            const edge = edges.get(id);
            if (edge) edge.uses.push(use);
            else edges.set(id, { id, source, target, uses: [use] });
        }
    }
    return { nodes, edges: [...edges.values()] };
}
