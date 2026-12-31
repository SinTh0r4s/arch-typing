import ELK, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import { describe, type Graph, type GraphEdge, type GraphNode } from './graph.js';

export interface Point {
    x: number;
    y: number;
}

export interface PlacedNode {
    node: GraphNode;
    parentId: string | undefined;
    /** Relative to the parent. */
    position: Point;
    /** On the whole canvas. */
    absolute: Point;
    width: number;
    height: number;
}

export interface PlacedEdge {
    edge: GraphEdge;
    points: Point[];
    label: Point | undefined;
}

export interface Layout {
    /** Parents come before their children. */
    nodes: PlacedNode[];
    edges: PlacedEdge[];
}

const NODE_HEIGHT = 76;
const GROUP_HEADER = 48;

const elk = new ELK();

const OPTIONS = {
    'elk.algorithm': 'layered',
    'elk.direction': 'RIGHT',
    'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    'elk.edgeRouting': 'ORTHOGONAL',
    'elk.spacing.nodeNode': '28',
    'elk.spacing.edgeNode': '18',
    'elk.spacing.edgeEdge': '10',
    'elk.spacing.componentComponent': '48',
    'elk.layered.spacing.nodeNodeBetweenLayers': '64',
    'elk.layered.spacing.edgeNodeBetweenLayers': '20',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '10',
    'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
    'elk.json.edgeCoords': 'ROOT',
    'elk.randomSeed': '1',
};

/** Fits the name and the line under it, plus the expand button. */
function nodeWidth({ component, type }: GraphNode): number {
    const button = type === 'component' && component.components.length > 0 ? 52 : 0;
    const text = Math.max(component.name.length * 8.4, describe(component).length * 6.4);
    return Math.round(Math.min(360, Math.max(180, 34 + text + button)));
}

function toElk(node: GraphNode): ElkNode {
    if (node.type !== 'group') return { id: node.id, width: nodeWidth(node), height: NODE_HEIGHT };
    return {
        id: node.id,
        layoutOptions: {
            ...OPTIONS,
            'elk.padding': `[top=${GROUP_HEADER + 20},left=24,bottom=24,right=24]`,
            'elk.nodeSize.constraints': 'MINIMUM_SIZE',
            'elk.nodeSize.minimum': `(${nodeWidth(node) + 100},${NODE_HEIGHT})`,
        },
        children: node.children.map(toElk),
    };
}

export async function layoutGraph(graph: Graph): Promise<Layout> {
    const result = await elk.layout({
        id: 'root',
        layoutOptions: { ...OPTIONS, 'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES' },
        children: graph.nodes.map(toElk),
        edges: graph.edges.map((edge) => ({
            id: edge.id,
            sources: [edge.source],
            targets: [edge.target],
            labels: edge.uses.length > 1 ? [{ text: String(edge.uses.length), width: 26, height: 18 }] : [],
        })),
    });

    const placed = new Map<string, ElkNode>();
    const routed = new Map<string, ElkExtendedEdge>();
    (function index(node: ElkNode) {
        placed.set(node.id, node);
        for (const edge of node.edges ?? []) routed.set(edge.id, edge);
        node.children?.forEach(index);
    })(result);

    const nodes: PlacedNode[] = [];
    (function place(siblings: GraphNode[], parentId: string | undefined, origin: Point) {
        for (const node of siblings) {
            const { x = 0, y = 0, width = 0, height = 0 } = placed.get(node.id)!;
            const absolute = { x: origin.x + x, y: origin.y + y };
            nodes.push({ node, parentId, position: { x, y }, absolute, width, height });
            place(node.children, node.id, absolute);
        }
    })(graph.nodes, undefined, { x: 0, y: 0 });

    const edges = graph.edges.map((edge): PlacedEdge => {
        const { sections = [], labels = [] } = routed.get(edge.id)!;
        const label = labels[0];
        return {
            edge,
            points: sections.flatMap((section) => [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]),
            label: label && { x: (label.x ?? 0) + (label.width ?? 0) / 2, y: (label.y ?? 0) + (label.height ?? 0) / 2 },
        };
    });
    return { nodes, edges };
}
