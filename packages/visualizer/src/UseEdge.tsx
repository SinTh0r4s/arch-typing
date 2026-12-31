import { type Edge, EdgeLabelRenderer, type EdgeProps } from '@xyflow/react';
import type { PlacedEdge, Point } from './layout.js';

export type UseEdgeData = { placed: PlacedEdge; endsAtPort: boolean; dimmed: boolean; highlighted: boolean; onSelect: () => void };
export type UseFlowEdge = Edge<UseEdgeData>;

const RADIUS = 8;

/** Draws the route that ELK calculated, with rounded corners. */
export function toPath(points: Point[]): string {
    return points
        .map((point, index) => {
            const previous = points[index - 1];
            const next = points[index + 1];
            if (!previous) return `M ${point.x} ${point.y}`;
            if (!next) return `L ${point.x} ${point.y}`;
            const enter = towards(point, previous);
            const leave = towards(point, next);
            return `L ${enter.x} ${enter.y} Q ${point.x} ${point.y} ${leave.x} ${leave.y}`;
        })
        .join(' ');
}

function towards(from: Point, to: Point): Point {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (length === 0) return from;
    const distance = Math.min(RADIUS, length / 2) / length;
    return { x: from.x + (to.x - from.x) * distance, y: from.y + (to.y - from.y) * distance };
}

export function UseEdge({ data }: EdgeProps<UseFlowEdge>) {
    if (!data) return null;
    const { placed, endsAtPort, dimmed, highlighted, onSelect } = data;
    const { uses } = placed.edge;
    const path = toPath(placed.points);
    const inheritance = uses.every((use) => use.kind === 'supertype');
    return (
        <>
            <path
                className="edge"
                d={path}
                data-dimmed={dimmed}
                data-highlighted={highlighted}
                data-inheritance={inheritance}
                markerEnd={endsAtPort ? undefined : highlighted ? 'url(#arrow-highlighted)' : 'url(#arrow)'}
            />
            <path className="react-flow__edge-interaction" d={path} fill="none" strokeOpacity={0} strokeWidth={14} />
            {placed.label && (
                <EdgeLabelRenderer>
                    <button
                        type="button"
                        className="edge-label nodrag nopan"
                        data-dimmed={dimmed}
                        data-highlighted={highlighted}
                        title={`${uses.length} uses`}
                        style={{ transform: `translate(-50%, -50%) translate(${placed.label.x}px, ${placed.label.y}px)` }}
                        onClick={onSelect}
                    >
                        {uses.length}
                    </button>
                </EdgeLabelRenderer>
            )}
        </>
    );
}
