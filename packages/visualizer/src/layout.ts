import ELK, { type ElkExtendedEdge, type ElkNode, type LayoutOptions } from 'elkjs/lib/elk.bundled.js';
import { type Box, describe, type GraphEdge, type Level, type Port } from './graph.js';

export interface Point {
    x: number;
    y: number;
}

export interface PlacedNode {
    id: string;
    /** A port is a dot on the border of the box in `parentId`. */
    content: { type: 'box'; box: Box } | { type: 'port'; port: Port };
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
    /** On the whole canvas, like the label. */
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
const PADDING = 24;
const PORT_SIZE = 12;
const LABEL_HEIGHT = 18;
/** Distance between lines that run next to each other from a box to where they were before it moved or grew. */
const LANE = 10;

const elk = new ELK();

const OPTIONS: LayoutOptions = {
    'elk.algorithm': 'layered',
    'elk.direction': 'RIGHT',
    'elk.edgeRouting': 'ORTHOGONAL',
    'elk.spacing.nodeNode': '28',
    'elk.spacing.edgeNode': '18',
    'elk.spacing.edgeEdge': '10',
    'elk.separateConnectedComponents': 'false',
    'elk.layered.spacing.nodeNodeBetweenLayers': '64',
    'elk.layered.spacing.edgeNodeBetweenLayers': '20',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '10',
    'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
    'elk.randomSeed': '1',
};

type Side = 'WEST' | 'EAST';

/** Where an arrow meets a box: on which side, and how far down. */
interface Dock {
    side: Side;
    y: number;
}

interface Size {
    width: number;
    height: number;
}

type Rectangle = Point & Size;

interface Route {
    points: Point[];
    label: Point | undefined;
}

/** One level without its content, by the ids of boxes, ports and arrows. */
interface Drawing extends Size {
    nodes: ReadonlyMap<string, Rectangle>;
    routes: ReadonlyMap<string, Route>;
}

interface PlacedBox extends Rectangle {
    box: Box;
    inside?: PlacedLevel;
}

/** All coordinates are relative to the box that the level is drawn in. */
interface PlacedLevel extends Size {
    boxes: PlacedBox[];
    ports: { port: Port; dock: Dock }[];
    edges: PlacedEdge[];
}

/** Fits the name and the line under it, plus the expand button. */
function closedWidth({ component, type }: Box): number {
    const button = type !== 'interface' && component.components.length > 0 ? 52 : 0;
    const text = Math.max(component.name.length * 8.4, describe(component).length * 6.4);
    return Math.round(Math.min(360, Math.max(180, 34 + text + button)));
}

const dockKey = (edgeId: string, end: 'source' | 'target') => `${edgeId}|${end}`;

/**
 * Lays out one level as if every box was closed, then the inside of the expanded boxes, and then makes room for
 * them. The first step does not depend on what is expanded, so opening a component leaves everything around it
 * as it was, apart from moving it out of the way.
 */
async function layoutLevel(level: Level, outerDocks: ReadonlyMap<string, Dock>, minWidth: number): Promise<PlacedLevel> {
    const isRoot = minWidth === 0;
    const ports = level.ports.map((port) => ({ port, dock: outerDocks.get(port.id)! })).sort((a, b) => a.dock.y - b.dock.y);
    const sideOf = new Map(ports.map(({ port, dock }) => [port.id, dock.side]));

    // ELK wants all arrows to run from left to right, so arrows from a right or to a left port are turned around.
    const isFlipped = (edge: GraphEdge) => sideOf.get(edge.source) === 'EAST' || sideOf.get(edge.target) === 'WEST';

    const portNodes = ports.map(({ port, dock }, index): ElkNode => ({
        id: port.id,
        width: PORT_SIZE,
        height: PORT_SIZE,
        layoutOptions: {
            'elk.layered.layering.layerConstraint': dock.side === 'WEST' ? 'FIRST_SEPARATE' : 'LAST_SEPARATE',
            'elk.position': `(0,${index})`,
            'elk.portConstraints': 'FIXED_POS',
        },
        ports: [
            {
                id: `${port.id}|center`,
                x: PORT_SIZE / 2,
                y: PORT_SIZE / 2,
                width: 0,
                height: 0,
                layoutOptions: { 'elk.port.side': dock.side === 'WEST' ? 'EAST' : 'WEST' },
            },
        ],
    }));

    const input: ElkNode = {
        id: 'level',
        layoutOptions: {
            ...OPTIONS,
            'elk.layered.crossingMinimization.semiInteractive': 'true',
            'elk.padding': isRoot
                ? '[top=0,left=0,bottom=0,right=0]'
                : `[top=${GROUP_HEADER + 12},left=${PADDING},bottom=${PADDING},right=${PADDING}]`,
        },
        children: [...portNodes, ...level.boxes.map((box) => ({ id: box.id, width: closedWidth(box), height: NODE_HEIGHT }))],
        edges: level.edges.map((edge) => {
            const ends = [edge.source, edge.target].map((id) => (sideOf.has(id) ? `${id}|center` : id));
            if (isFlipped(edge)) ends.reverse();
            return {
                id: edge.id,
                sources: [ends[0]!],
                targets: [ends[1]!],
                labels: edge.uses.length > 1 ? [{ text: String(edge.uses.length), width: 26, height: LABEL_HEIGHT }] : [],
            };
        }),
    };
    const result: ElkNode = await elk.layout(input);
    const closed = new Map((result.children ?? []).map((node) => [node.id, node as Rectangle]));
    const elkEdges = new Map((result.edges ?? []).map((edge) => [edge.id, edge]));
    const routes = new Map(level.edges.map((edge) => [edge.id, routeOf(elkEdges.get(edge.id)!, isFlipped(edge))]));

    const insides = new Map<string, PlacedLevel>();
    const docks = new Map<string, Dock>();
    if (level.boxes.some((box) => box.inner)) {
        for (const edge of level.edges) {
            const { points } = routes.get(edge.id)!;
            for (const end of ['source', 'target'] as const) {
                const node = closed.get(edge[end])!;
                const point = end === 'source' ? points[0]! : points.at(-1)!;
                docks.set(dockKey(edge.id, end), {
                    side: point.x - node.x < node.width / 2 ? 'WEST' : 'EAST',
                    y: point.y - node.y,
                });
            }
        }
        await Promise.all(
            level.boxes.map(async (box) => {
                if (!box.inner) return;
                const keyOf = (port: Port) => dockKey(port.edgeId, port.direction === 'out' ? 'source' : 'target');
                const outer = new Map(box.inner.ports.map((port) => [port.id, docks.get(keyOf(port))!]));
                const inside = await layoutLevel(box.inner, outer, closedWidth(box) + 60);
                insides.set(box.id, inside);
                for (const { port, dock } of inside.ports) docks.set(keyOf(port), dock);
            }),
        );
    }
    const { nodes, routes: finalRoutes, width, height } =
        insides.size > 0
            ? makeRoom({ nodes: closed, routes, width: result.width ?? 0, height: result.height ?? 0 }, insides, docks, level.edges)
            : { nodes: closed, routes, width: result.width ?? 0, height: result.height ?? 0 };

    // Draw the border of the surrounding box through the dots.
    const centerX = (side: Side) => {
        const first = ports.find(({ dock }) => dock.side === side);
        return first && nodes.get(first.port.id)!.x + PORT_SIZE / 2;
    };
    const left = centerX('WEST') ?? 0;
    const right = Math.max(centerX('EAST') ?? width, left + minWidth);
    const eastShift = right - (centerX('EAST') ?? right);

    return {
        width: right - left,
        height,
        boxes: level.boxes.map((box) => {
            const { x, y, width, height } = nodes.get(box.id)!;
            const inside = insides.get(box.id);
            return { box, x: x - left, y, width, height, ...(inside && { inside }) };
        }),
        ports: ports.map(({ port, dock }) => ({
            port,
            dock: { side: dock.side, y: nodes.get(port.id)!.y + PORT_SIZE / 2 },
        })),
        edges: level.edges.map((edge) => {
            const { points, label } = finalRoutes.get(edge.id)!;
            if (sideOf.get(edge.source) === 'EAST') points[0]!.x += eastShift;
            if (sideOf.get(edge.target) === 'EAST') points.at(-1)!.x += eastShift;
            const move = (point: Point) => ({ x: point.x - left, y: point.y });
            return { edge, points: points.map(move), label: label && move(label) };
        }),
    };
}

/**
 * Stretches a layout so that the expanded boxes fit in. Space is inserted along whole vertical and horizontal
 * lines, so everything else keeps its place relative to its surroundings and no new crossings appear. Where a
 * line no longer meets its box at the right height, it runs next to the box for a short distance.
 */
function makeRoom(before: Drawing, grown: ReadonlyMap<string, Size>, docks: ReadonlyMap<string, Dock>, edges: readonly GraphEdge[]): Drawing {
    const stretchY = insertRows(before.nodes, grown);
    const placeY = (id: string, { y, height }: Rectangle) => {
        const size = grown.get(id);
        if (!size) return stretchY(y + height / 2) - height / 2;
        return (stretchY(y) + stretchY(y + height) - size.height) / 2;
    };

    // Each box is in one column, and lines only change their height between the columns.
    interface Column {
        start: number;
        end: number;
        growth: number;
        lanes: Record<Side, number>;
    }
    const columns: Column[] = [];
    const columnOf = new Map<string, Column>();
    for (const [id, { x, width }] of [...before.nodes].sort(([, a], [, b]) => a.x - b.x)) {
        let column = columns.at(-1);
        if (!column || x >= column.end) {
            column = { start: x, end: x, growth: 0, lanes: { WEST: 0, EAST: 0 } };
            columns.push(column);
        }
        column.end = Math.max(column.end, x + width);
        columnOf.set(id, column);
    }
    for (const [id, { width }] of grown) {
        const column = columnOf.get(id)!;
        column.growth = Math.max(column.growth, before.nodes.get(id)!.x + width - column.end);
    }

    // Lines that have to run up or down next to their box each get a lane, the outermost one closest to the box.
    interface Detour {
        key: string;
        column: Column;
        side: Side;
        from: number;
        to: number;
        lane: number;
    }
    const detours = new Map<string, Detour>();
    const groups = new Map<string, Detour[]>();
    for (const edge of edges) {
        const { points } = before.routes.get(edge.id)!;
        for (const end of ['source', 'target'] as const) {
            const key = dockKey(edge.id, end);
            const { side, y } = docks.get(key)!;
            const from = placeY(edge[end], before.nodes.get(edge[end])!) + y;
            const to = stretchY((end === 'source' ? points[0]! : points.at(-1)!).y);
            if (Math.abs(from - to) < 0.5) continue;
            const detour: Detour = { key, column: columnOf.get(edge[end])!, side, from, to, lane: 0 };
            detours.set(key, detour);
            const group = `${edge[end]}|${side}|${to < from ? 'up' : 'down'}`;
            groups.set(group, [...(groups.get(group) ?? []), detour]);
        }
    }
    for (const group of groups.values()) {
        group.sort((a, b) => (a.to < a.from ? a.from - b.from : b.from - a.from));
        group.forEach((detour, index) => (detour.lane = index + 1));
        const { column, side } = group[0]!;
        column.lanes[side] = Math.max(column.lanes[side], group.length);
    }

    const stretchX = (x: number) => {
        let result = x;
        for (const { start, end, growth, lanes } of columns) {
            if (x >= start) result += lanes.WEST * LANE;
            if (x >= end) result += growth + lanes.EAST * LANE;
        }
        return result;
    };
    const nodes = new Map(
        [...before.nodes].map(([id, node]) => {
            const { width, height } = grown.get(id) ?? node;
            return [id, { x: stretchX(node.x), y: placeY(id, node), width, height }];
        }),
    );

    /** From the box to where the line continues as before. */
    const leave = (edge: GraphEdge, end: 'source' | 'target'): Point[] => {
        const key = dockKey(edge.id, end);
        const { side, y } = docks.get(key)!;
        const node = nodes.get(edge[end])!;
        const outwards = side === 'WEST' ? -1 : 1;
        // An arrowhead stops at the edge of the dot instead of its center.
        const gap = end === 'target' && grown.has(edge.target) ? PORT_SIZE / 2 : 0;
        const start = { x: (side === 'WEST' ? node.x : node.x + node.width) + outwards * gap, y: node.y + y };
        const detour = detours.get(key);
        if (!detour) return [start];
        const { column, lane, to } = detour;
        const border = side === 'WEST' ? stretchX(column.start) : stretchX(column.end) - column.lanes.EAST * LANE;
        const x = border + outwards * lane * LANE;
        return [start, { x, y: start.y }, { x, y: to }];
    };
    const routes = new Map(
        edges.map((edge) => {
            const { points, label } = before.routes.get(edge.id)!;
            const bends = points.slice(1, -1).map(({ x, y }) => ({ x: stretchX(x), y: stretchY(y) }));
            // A label is just below its line and moves with it.
            const lineOffset = LABEL_HEIGHT / 2 + 3;
            return [
                edge.id,
                {
                    points: [...leave(edge, 'source'), ...bends, ...leave(edge, 'target').reverse()],
                    label: label && { x: stretchX(label.x), y: stretchY(label.y - lineOffset) + lineOffset },
                },
            ];
        }),
    );
    return { nodes, routes, width: stretchX(before.width), height: stretchY(before.height) };
}

/** Finds the rows to insert, one for all expanded boxes that are next to each other. */
function insertRows(nodes: ReadonlyMap<string, Rectangle>, grown: ReadonlyMap<string, Size>): (y: number) => number {
    const rows: { y: number; height: number }[] = [];
    let open = [...grown]
        .map(([id, size]) => {
            const { y, height } = nodes.get(id)!;
            return { top: y, bottom: y + height, missing: size.height - height };
        })
        .sort((a, b) => a.bottom - b.bottom);
    while (open.length > 0) {
        const { bottom } = open[0]!;
        const together = open.filter(({ top }) => top < bottom);
        open = open.filter(({ top }) => top >= bottom);
        rows.push({
            y: (Math.max(...together.map(({ top }) => top)) + bottom) / 2,
            height: Math.max(0, ...together.map(({ missing }) => missing)),
        });
    }
    return (y) => rows.reduce((sum, row) => (y > row.y ? sum + row.height : sum), y);
}

function routeOf(edge: ElkExtendedEdge, flipped: boolean): Route {
    const points = (edge.sections ?? []).flatMap((section) =>
        [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map((point) => ({ ...point })),
    );
    if (flipped) points.reverse();
    const label = edge.labels?.[0];
    return {
        points,
        label: label && { x: (label.x ?? 0) + (label.width ?? 0) / 2, y: (label.y ?? 0) + (label.height ?? 0) / 2 },
    };
}

export async function layoutGraph(root: Level): Promise<Layout> {
    const layout: Layout = { nodes: [], edges: [] };
    (function place(level: PlacedLevel, parentId: string | undefined, origin: Point) {
        const move = (point: Point) => ({ x: origin.x + point.x, y: origin.y + point.y });
        for (const { box, x, y, width, height, inside } of level.boxes) {
            const absolute = move({ x, y });
            layout.nodes.push({ id: box.id, content: { type: 'box', box }, parentId, position: { x, y }, absolute, width, height });
            if (inside) place(inside, box.id, absolute);
        }
        for (const { port, dock } of level.ports) {
            const position = { x: (dock.side === 'WEST' ? 0 : level.width) - PORT_SIZE / 2, y: dock.y - PORT_SIZE / 2 };
            layout.nodes.push({
                id: port.id,
                content: { type: 'port', port },
                parentId,
                position,
                absolute: move(position),
                width: PORT_SIZE,
                height: PORT_SIZE,
            });
        }
        for (const { edge, points, label } of level.edges) {
            layout.edges.push({ edge, points: points.map(move), label: label && move(label) });
        }
    })(await layoutLevel(root, new Map(), 0), undefined, { x: 0, y: 0 });
    return layout;
}
