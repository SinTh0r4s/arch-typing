import type { CodeReference, Component, TypeSignature, Use } from '@arch-typing/schema';
import { describe } from './graph.js';

type Lookup = ReadonlyMap<string, Component>;

const Reference = ({ value }: { value: CodeReference | undefined }) =>
    value ? (
        <span className="reference">
            {value.file}:{value.startLine}
        </span>
    ) : null;

/** Drops the module path in front of the class name, which the component already shows. */
const shortId = (id: string) => {
    const parts = id.split('.');
    const start = parts.findIndex((part) => /^[A-Z]/.test(part));
    return parts.slice(start < 0 ? -1 : start).join('.');
};

function UseList({ uses }: { uses: readonly Use[] }) {
    return (
        <ul>
            {uses.map((use, index) => (
                <li key={index}>
                    <code>{shortId(use.from)}</code> <span className="use-kind">{use.kind}</span> <code>{shortId(use.to)}</code>
                    <Reference value={use.reference} />
                </li>
            ))}
        </ul>
    );
}

function Signature({ type }: { type: TypeSignature }) {
    return (
        <li>
            <code className="type-name">{type.name}</code>
            <Reference value={type.reference} />
            {type.members.length > 0 && (
                <ul>
                    {type.members.map((member) => (
                        <li key={member.id}>
                            <code>
                                {member.type === 'property'
                                    ? `${member.name}: ${member.typeStr}`
                                    : `${member.name}(${member.parameters.map((p) => `${p.name}: ${p.typeStr}`).join(', ')}) → ${member.returnTypeStr}`}
                            </code>
                            <Reference value={member.reference} />
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

export function ComponentDetails({ component, components }: { component: Component; components: Lookup }) {
    const { promotion } = component;
    return (
        <>
            <h2>{component.name}</h2>
            <p className="node-meta">{describe(component)}</p>
            <p className="full-id">{component.id}</p>
            {promotion && (
                <p>
                    Promoted because of: {promotion.reason}
                    {promotion.usedBy.length > 0 &&
                        ` by ${promotion.usedBy.map((id) => components.get(id)?.name ?? id).join(', ')}`}
                    .
                </p>
            )}
            {component.closure.length > 0 && (
                <>
                    <h3>Public signature</h3>
                    <ul>
                        {component.closure.map((type) => (
                            <Signature key={type.id} type={type} />
                        ))}
                    </ul>
                </>
            )}
            {component.implementation.length > 0 && (
                <>
                    <h3>Implementation</h3>
                    <ul>
                        {component.implementation.map((element) => (
                            <li key={element.id}>
                                <code>{shortId(element.id)}</code>
                                <Reference value={element.reference} />
                            </li>
                        ))}
                    </ul>
                </>
            )}
            {component.uses.length > 0 && (
                <>
                    <h3>Uses ({component.uses.length})</h3>
                    <UseList uses={component.uses} />
                </>
            )}
        </>
    );
}

export function EdgeDetails({ from, to, uses }: { from: Component; to: Component; uses: readonly Use[] }) {
    return (
        <>
            <h2>
                {from.name} → {to.name}
            </h2>
            <h3>Uses ({uses.length})</h3>
            <UseList uses={uses} />
        </>
    );
}
