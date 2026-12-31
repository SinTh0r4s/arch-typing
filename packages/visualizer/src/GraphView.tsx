import type { ComponentDocument, Use } from '@arch-typing/schema';
import { Background, Controls, MiniMap, ReactFlow, useReactFlow } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ComponentFlowNode, ComponentNode, ExpandedNode, PortNode, type PortFlowNode } from './ComponentNode.js';
import { ComponentDetails, EdgeDetails } from './Details.js';
import { buildGraph, type Filters, isShown, kindOf, walk } from './graph.js';
import { type Layout, layoutGraph, type Point } from './layout.js';
import { UseEdge, type UseFlowEdge } from './UseEdge.js';

const nodeTypes = { component: ComponentNode, interface: ComponentNode, expanded: ExpandedNode, port: PortNode };
const edgeTypes = { use: UseEdge };

type FlowNode = ComponentFlowNode | PortFlowNode;
type Selection = { type: 'node' | 'edge'; id: string };

export function GraphView({ document, filters }: { document: ComponentDocument; filters: Filters }) {
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
    const [layout, setLayout] = useState<Layout>();
    const [error, setError] = useState<string>();
    const [selection, setSelection] = useState<Selection>();
    const flow = useReactFlow();
    const layoutRef = useRef<Layout>(undefined);
    /** The component that was just toggled and where it was, so that it stays in place on the screen. */
    const anchor = useRef<{ id: string; position: Point }>(undefined);

    const components = useMemo(() => new Map([...walk(document.components)].map((c) => [c.id, c])), [document]);

    useEffect(() => {
        let current = true;
        layoutGraph(buildGraph(document, expanded, filters)).then(
            (next) => {
                if (!current) return;
                const first = layoutRef.current === undefined;
                layoutRef.current = next;
                setLayout(next);
                setError(undefined);

                const held = anchor.current;
                anchor.current = undefined;
                const moved = held && next.nodes.find((placed) => placed.id === held.id);
                if (first) {
                    requestAnimationFrame(() => void flow.fitView({ padding: '32px' }));
                } else if (held && moved) {
                    const { x, y, zoom } = flow.getViewport();
                    void flow.setViewport({
                        x: x + (held.position.x - moved.absolute.x) * zoom,
                        y: y + (held.position.y - moved.absolute.y) * zoom,
                        zoom,
                    });
                }
            },
            (reason: unknown) => current && setError(String(reason)),
        );
        return () => {
            current = false;
        };
    }, [document, expanded, filters, flow]);

    const toggle = useCallback((id: string) => {
        const placed = layoutRef.current?.nodes.find((node) => node.id === id);
        anchor.current = placed && { id, position: placed.absolute };
        setSelection(undefined);
        setExpanded((previous) => {
            const next = new Set(previous);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    }, []);

    const { nodes, edges } = useMemo(() => {
        if (!layout) return { nodes: [], edges: [] };

        // Selecting something follows its uses through all ports and fades everything else.
        const parents = new Map(layout.nodes.map((placed) => [placed.id, placed.parentId]));
        const lit = new Set<string>();
        const litEdges = new Set<string>();
        const light = (id: string) => {
            for (let node: string | undefined = id; node !== undefined; node = parents.get(node)) lit.add(node);
        };
        const selectedUses = new Set<Use>();
        if (selection?.type === 'edge') {
            layout.edges.find(({ edge }) => edge.id === selection.id)?.edge.uses.forEach((use) => selectedUses.add(use));
        } else if (selection) {
            const isInside = (id: string | undefined): boolean =>
                id !== undefined && (id === selection.id || isInside(parents.get(id)));
            for (const { id } of layout.nodes) if (isInside(id)) light(id);
            for (const { edge } of layout.edges) {
                if (isInside(edge.source) || isInside(edge.target)) edge.uses.forEach((use) => selectedUses.add(use));
            }
        }
        for (const { edge } of layout.edges) {
            if (!edge.uses.some((use) => selectedUses.has(use))) continue;
            litEdges.add(edge.id);
            light(edge.source);
            light(edge.target);
        }

        const nodes = layout.nodes.map(({ id, content, parentId, position, width, height }): FlowNode => {
            const dimmed = selection !== undefined && !lit.has(id);
            const placement = { id, position, width, height, ...(parentId !== undefined && { parentId }) };
            if (content.type === 'port') {
                const data = { port: content.port, dimmed, highlighted: selection !== undefined && !dimmed };
                return { ...placement, type: 'port', zIndex: 3, data };
            }
            const { box } = content;
            return {
                ...placement,
                type: box.type,
                zIndex: box.type === 'expanded' ? 0 : 2,
                data: {
                    box,
                    innerCount: box.component.components.filter((child) => isShown(child, filters)).length,
                    dimmed,
                    selected: selection?.id === id,
                    onToggle: toggle,
                },
            };
        });
        const edges = layout.edges.map(
            (placed): UseFlowEdge => ({
                id: placed.edge.id,
                type: 'use',
                source: placed.edge.source,
                target: placed.edge.target,
                zIndex: 1,
                data: {
                    placed,
                    endsAtPort: layout.nodes.some(({ id, content }) => id === placed.edge.target && content.type === 'port'),
                    dimmed: selection !== undefined && !litEdges.has(placed.edge.id),
                    highlighted: litEdges.has(placed.edge.id),
                    onSelect: () => setSelection({ type: 'edge', id: placed.edge.id }),
                },
            }),
        );
        return { nodes, edges };
    }, [layout, selection, filters, toggle]);

    const selectedContent = selection && layout?.nodes.find(({ id }) => id === selection.id)?.content;
    const selectedBox = selectedContent?.type === 'box' ? selectedContent.box : undefined;
    const selectedEdge = selection && layout?.edges.find(({ edge }) => edge.id === selection.id)?.edge;

    return (
        <div className="graph">
            <svg className="markers" aria-hidden="true">
                <defs>
                    {['arrow', 'arrow-highlighted'].map((id) => (
                        <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
                            <path d="M 0 0 L 10 5 L 0 10 z" />
                        </marker>
                    ))}
                </defs>
            </svg>
            <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                zIndexMode="manual"
                minZoom={0.1}
                maxZoom={2}
                nodesDraggable={false}
                nodesConnectable={false}
                onNodeClick={(_, node) =>
                    // A dot stands for the arrow that continues outside.
                    setSelection('port' in node.data ? { type: 'edge', id: node.data.port.edgeId } : { type: 'node', id: node.id })
                }
                onEdgeClick={(_, edge) => setSelection({ type: 'edge', id: edge.id })}
                onPaneClick={() => setSelection(undefined)}
            >
                <Background gap={24} />
                <Controls showInteractive={false} />
                <MiniMap
                    style={{ width: 160, height: 104 }}
                    pannable
                    zoomable
                    nodeClassName={(node) => {
                        const { data } = node as FlowNode;
                        return 'box' in data ? `minimap-${node.type} ${kindOf(data.box.component)}` : 'minimap-port';
                    }}
                />
            </ReactFlow>
            {error && <p className="message error">The layout failed: {error}</p>}
            {(selectedBox || selectedEdge) && (
                <aside className="details">
                    <button type="button" className="close" aria-label="Close details" onClick={() => setSelection(undefined)}>
                        ×
                    </button>
                    {selectedBox && <ComponentDetails component={selectedBox.component} components={components} />}
                    {selectedEdge && (
                        <EdgeDetails from={selectedEdge.from} to={selectedEdge.to} uses={selectedEdge.uses} />
                    )}
                </aside>
            )}
        </div>
    );
}
