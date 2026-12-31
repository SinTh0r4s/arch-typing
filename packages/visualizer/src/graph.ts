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

export interface Box {
    /** The component's id. The interface box inside an expanded component adds a suffix. */
    id: string;
    component: Component;
    /**
     * - `component`: a closed component
     * - `expanded`: an open component, drawn around its inner components
     * - `interface`: the component itself, drawn inside its own open box
     */
    type: 'component' | 'expanded' | 'interface';
    /** Only on expanded boxes. */
    inner?: Level;
}

/**
 * A dot on the border of an expanded component. The arrow outside stays the one that the closed component had,
 * and everything inside that contributes to it connects to the dot.
 */
export interface Port {
    id: string;
    /** The arrow outside that continues here. */
    edgeId: string;
    direction: 'in' | 'out';
}

export interface GraphEdge {
    id: string;
    /** A box or a port of the same level. */
    source: string;
    target: string;
    /** What the arrow connects in the end, also when it is drawn to a port. */
    from: Component;
    to: Component;
    /** Every place in the code that this arrow stands for. */
    uses: Use[];
}

/** What is drawn directly inside one box, or on the canvas itself. */
export interface Level {
    boxes: Box[];
    ports: Port[];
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
 * Turns the document into what is visible right now. Uses of components inside a closed one are drawn from and
 * to the closed one, and all uses between the same two boxes share one arrow. An arrow never crosses the border
 * of an expanded component: it ends at a port, and a separate arrow inside continues from there.
 */
export function buildGraph(document: ComponentDocument, expanded: ReadonlySet<string>, filters: Filters): Level {
    /** The boxes around each component, from the outermost to the one that represents it. */
    const paths = new Map<string, Box[]>();
    const edges = new Map<string, GraphEdge>();
    const ports = new Map<string, Port>();

    function buildLevel(components: readonly Component[], around: Box[]): Level {
        const boxes = components.filter((component) => isShown(component, filters)).map((c) => buildBox(c, around));
        return { boxes, ports: [], edges: [] };
    }

    function buildBox(component: Component, around: Box[]): Box {
        const box: Box = { id: component.id, component, type: 'component' };
        const path = [...around, box];
        if (expanded.has(component.id) && component.components.some((child) => isShown(child, filters))) {
            const self: Box = { id: interfaceId(component.id), component, type: 'interface' };
            box.type = 'expanded';
            box.inner = buildLevel(component.components, path);
            box.inner.boxes.unshift(self);
            paths.set(component.id, [...path, self]);
        } else {
            for (const hidden of walk([component])) {
                if (isShown(hidden, filters)) paths.set(hidden.id, path);
            }
        }
        return box;
    }

    function addUse(level: Level, edge: Omit<GraphEdge, 'id' | 'uses'>, use: Use): GraphEdge {
        const id = `${edge.source} -> ${edge.target}`;
        let existing = edges.get(id);
        if (!existing) {
            existing = { id, ...edge, uses: [] };
            edges.set(id, existing);
            level.edges.push(existing);
        }
        existing.uses.push(use);
        return existing;
    }

    function portFor(level: Level, box: Box, outside: GraphEdge, direction: Port['direction']): string {
        const id = `${box.id}::${direction}::${outside.id}`;
        if (!ports.has(id)) {
            const port: Port = { id, edgeId: outside.id, direction };
            ports.set(id, port);
            level.ports.push(port);
        }
        return id;
    }

    const root = buildLevel(document.components, []);
    for (const component of walk(document.components)) {
        const sourcePath = paths.get(component.id);
        if (!sourcePath) continue;
        for (const use of component.uses) {
            const targetPath = paths.get(use.target);
            if (!targetPath) continue;
            const split = sourcePath.findIndex((box, index) => box !== targetPath[index]);
            if (split < 0) continue;

            const from = sourcePath[split]!;
            const to = targetPath[split]!;
            const level = sourcePath[split - 1]?.inner ?? root;
            const crossing = addUse(level, { source: from.id, target: to.id, from: from.component, to: to.component }, use);

            let outside = crossing;
            for (let depth = split + 1; depth < sourcePath.length; depth++) {
                const [parent, box] = [sourcePath[depth - 1]!, sourcePath[depth]!];
                const port = portFor(parent.inner!, parent, outside, 'out');
                outside = addUse(parent.inner!, { source: box.id, target: port, from: box.component, to: to.component }, use);
            }
            outside = crossing;
            for (let depth = split + 1; depth < targetPath.length; depth++) {
                const [parent, box] = [targetPath[depth - 1]!, targetPath[depth]!];
                const port = portFor(parent.inner!, parent, outside, 'in');
                outside = addUse(parent.inner!, { source: port, target: box.id, from: from.component, to: box.component }, use);
            }
        }
    }
    return root;
}
