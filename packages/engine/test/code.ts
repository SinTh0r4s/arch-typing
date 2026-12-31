import type { Component, Contract, Fact, FactFile } from '@arch-typing/schema';
import { inferComponents, type InferenceOptions } from '../src/index.js';

export interface TypeSketch {
    contract?: Contract | string;
    extends?: string[];
    /** Types in the public signature. */
    exposes?: string[];
    properties?: string[];
    /** Types whose constructor is called from the type's code. */
    creates?: string[];
    calls?: string[];
    aliasOf?: string[];
    owner?: string;
    package?: string;
    static?: boolean;
}

let line = 1;
const reference = () => ({ file: 'code.py', startLine: line++, startColumn: 1, endLine: line, endColumn: 9 });

/** Each type has a public function `api`, and a private function `run` that contains its calls. */
export function code(types: Record<string, TypeSketch>, more: Fact[] = []): FactFile {
    const facts: Fact[] = [];
    line = 1;
    const fn = (id: string, owner: string, extra: object = {}): Fact => ({
        type: 'function', id, owner, name: id.split('.').at(-1)!, isPublic: true, parameters: [], returnTypes: [],
        returnTypeStr: '', isConstructor: false, reference: reference(), ...extra,
    });
    for (const [id, type] of Object.entries(types)) {
        const contract = typeof type.contract === 'string' ? { scope: type.contract } : type.contract;
        facts.push({
            type: 'class', id, name: id, isPublic: true, reference: reference(),
            ...(contract && { contract }),
            ...(type.aliasOf && { aliasOf: type.aliasOf }),
            ...(type.owner && { owner: type.owner }),
            ...(type.package && { externalPackage: type.package }),
        });
        if (type.aliasOf || type.package) continue;
        if (!type.static) facts.push(fn(`${id}.new`, id, { isConstructor: true }));
        facts.push(fn(`${id}.api`, id, { returnTypes: type.exposes ?? [] }), fn(`${id}.run`, id, { isPublic: false }));
        for (const name of type.properties ?? []) {
            facts.push({ type: 'property', id: `${id}.${name}`, owner: id, name, isPublic: true, types: ['stdlib.int'], typeStr: 'int', reference: reference() });
        }
        for (const supertype of type.extends ?? []) facts.push({ type: 'supertype', subtype: id, supertype });
        for (const target of [...(type.creates ?? []).map((created) => `${created}.new`), ...(type.calls ?? [])]) facts.push(call(`${id}.run`, target));
    }
    return { formatVersion: '0.1', language: 'test', facts: [...facts, ...more] };
}

export const call = (source: string, target: string): Fact => ({ type: 'call_dependency', source, target, reference: reference() });

export const freeFunction = (id: string): Fact => ({
    type: 'function', id, name: id, isPublic: true, parameters: [], returnTypes: [], returnTypeStr: '', isConstructor: false, reference: reference(),
});

export interface Found extends Component {
    parent: string | undefined;
    /** Every type in the component, in the closure or behind it. */
    types: string[];
}

export function inferAll(facts: FactFile, options?: InferenceOptions): Map<string, Found> {
    const all = new Map<string, Found>();
    const classes = new Set(facts.facts.flatMap((fact) => (fact.type === 'class' ? [fact.id] : [])));
    (function collect(components: readonly Component[], parent: string | undefined) {
        for (const component of components) {
            const types = [...component.closure, ...component.implementation].map(({ id }) => id).filter((id) => classes.has(id)).sort();
            all.set(component.id, { ...component, parent, types });
            collect(component.components, component.id);
        }
    })(inferComponents(facts, options).components, undefined);
    return all;
}

/** Component id to the types in it. */
export const grouping = (facts: FactFile) => Object.fromEntries([...inferAll(facts)].map(([id, { types }]) => [id, types]));
