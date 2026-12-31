import { Handle, type Node, type NodeProps, Position } from '@xyflow/react';
import { type Box, describe, kindOf, type Port } from './graph.js';

export type ComponentNodeData = {
    box: Box;
    innerCount: number;
    dimmed: boolean;
    selected: boolean;
    onToggle: (componentId: string) => void;
};
export type ComponentFlowNode = Node<ComponentNodeData>;
export type PortFlowNode = Node<{ port: Port; dimmed: boolean; highlighted: boolean }>;

/** A closed component, or the component's own interface inside its expanded group. */
export function ComponentNode({ data }: NodeProps<ComponentFlowNode>) {
    const { component, type } = data.box;
    return (
        <div
            className={`node ${kindOf(component)}`}
            data-dimmed={data.dimmed}
            data-selected={data.selected}
            data-origin={component.origin}
        >
            <Handle type="target" position={Position.Left} isConnectable={false} />
            <div className="node-text">
                <div className="node-name" title={component.id}>
                    {component.name}
                </div>
                <div className="node-meta">{type === 'interface' ? 'own interface and code' : describe(component)}</div>
            </div>
            {type === 'component' && data.innerCount > 0 && (
                <button
                    type="button"
                    className="toggle nodrag nopan"
                    aria-label={`Expand ${component.name}`}
                    title={`Show the ${data.innerCount} components inside`}
                    onClick={(event) => {
                        event.stopPropagation();
                        data.onToggle(component.id);
                    }}
                >
                    + {data.innerCount}
                </button>
            )}
            <Handle type="source" position={Position.Right} isConnectable={false} />
        </div>
    );
}

/** The dot where the arrows inside an expanded component join the arrow outside. */
export function PortNode({ data }: NodeProps<PortFlowNode>) {
    return (
        <div className="port" data-dimmed={data.dimmed} data-highlighted={data.highlighted}>
            <Handle type="target" position={Position.Left} isConnectable={false} />
            <Handle type="source" position={Position.Right} isConnectable={false} />
        </div>
    );
}

/** An expanded component. Its inner components are drawn on top of it. */
export function ExpandedNode({ data }: NodeProps<ComponentFlowNode>) {
    const { component } = data.box;
    return (
        <div className={`group ${kindOf(component)}`} data-dimmed={data.dimmed} data-selected={data.selected}>
            <Handle type="target" position={Position.Left} isConnectable={false} />
            <Handle type="source" position={Position.Right} isConnectable={false} />
            <div className="group-header">
                <div className="node-name" title={component.id}>
                    {component.name}
                </div>
                <div className="node-meta">{describe(component)}</div>
                <button
                    type="button"
                    className="toggle nodrag nopan"
                    aria-label={`Collapse ${component.name}`}
                    title="Hide the components inside"
                    onClick={(event) => {
                        event.stopPropagation();
                        data.onToggle(component.id);
                    }}
                >
                    −
                </button>
            </div>
        </div>
    );
}
