import type { ComponentDocument } from '@arch-typing/schema';
import { Background, Controls, MiniMap, ReactFlow, useReactFlow } from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type ComponentFlowNode, ComponentNode, GroupNode } from './ComponentNode.js';
import { ComponentDetails, EdgeDetails } from './Details.js';
import { buildGraph, type Filters, isShown, kindOf, walk } from './graph.js';
import { type Layout, layoutGraph, type Point } from './layout.js';
import { UseEdge, type UseFlowEdge } from './UseEdge.js';

const nodeTypes = { component: ComponentNode, interface: ComponentNode, expanded: GroupNode };
const edgeTypes = { use: UseEdge };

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
                const moved = held && next.nodes.find((placed) => placed.node.id === held.id);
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
        const placed = layoutRef.current?.nodes.find(({ node }) => node.id === id);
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

        // Selecting something keeps it and everything connected to it, and fades the rest.
        const lit = new Set<string>();
        const litEdges = new Set<string>();
        if (selection) {
            const parents = new Map(layout.nodes.map((placed) => [placed.node.id, placed.parentId]));
            const isInside = (id: string | undefined): boolean =>
                id !== undefined && (id === selection.id || isInside(parents.get(id)));
            const light = (id: string | undefined) => {
                for (let node = id; node !== undefined; node = parents.get(node)) lit.add(node);
            };
            for (const { node } of layout.nodes) if (isInside(node.id)) light(node.id);
            for (const { edge } of layout.edges) {
                if (selection.type === 'edge' ? edge.id === selection.id : isInside(edge.source) || isInside(edge.target)) {
                    litEdges.add(edge.id);
                    light(edge.source);
                    light(edge.target);
                }
            }
        }

        const nodes = layout.nodes.map(
            ({ node, parentId, position, width, height }): ComponentFlowNode => ({
                id: node.id,
                // React Flow has a built-in type called "group", with its own frame.
                type: node.type === 'group' ? 'expanded' : node.type,
                position,
                width,
                height,
                ...(parentId !== undefined && { parentId }),
                zIndex: node.type === 'group' ? 0 : 2,
                data: {
                    node,
                    innerCount: node.component.components.filter((child) => isShown(child, filters)).length,
                    dimmed: selection !== undefined && !lit.has(node.id),
                    selected: selection?.id === node.id,
                    onToggle: toggle,
                },
            }),
        );
        const edges = layout.edges.map(
            (placed): UseFlowEdge => ({
                id: placed.edge.id,
                type: 'use',
                source: placed.edge.source,
                target: placed.edge.target,
                zIndex: 1,
                data: {
                    placed,
                    dimmed: selection !== undefined && !litEdges.has(placed.edge.id),
                    highlighted: litEdges.has(placed.edge.id),
                    onSelect: () => setSelection({ type: 'edge', id: placed.edge.id }),
                },
            }),
        );
        return { nodes, edges };
    }, [layout, selection, filters, toggle]);

    const selectedNode = selection && layout?.nodes.find(({ node }) => node.id === selection.id)?.node;
    const selectedEdge = selection && layout?.edges.find(({ edge }) => edge.id === selection.id)?.edge;
    const componentOf = (nodeId: string) => layout!.nodes.find(({ node }) => node.id === nodeId)!.node.component;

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
                onNodeClick={(_, node) => setSelection({ type: 'node', id: node.id })}
                onEdgeClick={(_, edge) => setSelection({ type: 'edge', id: edge.id })}
                onPaneClick={() => setSelection(undefined)}
            >
                <Background gap={24} />
                <Controls showInteractive={false} />
                <MiniMap
                    style={{ width: 160, height: 104 }}
                    pannable
                    zoomable
                    nodeClassName={(node) => `minimap-${node.type} ${kindOf((node as ComponentFlowNode).data.node.component)}`}
                />
            </ReactFlow>
            {error && <p className="message error">The layout failed: {error}</p>}
            {(selectedNode || selectedEdge) && (
                <aside className="details">
                    <button type="button" className="close" aria-label="Close details" onClick={() => setSelection(undefined)}>
                        ×
                    </button>
                    {selectedNode && <ComponentDetails component={selectedNode.component} components={components} />}
                    {selectedEdge && (
                        <EdgeDetails
                            from={componentOf(selectedEdge.source)}
                            to={componentOf(selectedEdge.target)}
                            uses={selectedEdge.uses}
                        />
                    )}
                </aside>
            )}
        </div>
    );
}
