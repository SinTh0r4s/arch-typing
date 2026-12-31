import { describe, expect, it } from 'vitest';
import {
    type Component,
    type ComponentDocument,
    componentDocumentSchema,
    createJsonSchemas,
    type FactFile,
    factFileSchema,
} from '../src/index.js';

const reference = { file: 'shop/orders.py', startLine: 3, startColumn: 9, endLine: 3, endColumn: 25 };

const factFile: FactFile = {
    formatVersion: '0.1',
    language: 'python',
    revision: '7e6252d',
    facts: [
        { type: 'namespace', id: 'shop', name: 'shop', isPublic: true },
        {
            type: 'class',
            id: 'shop.OrderService',
            owner: 'shop',
            name: 'OrderService',
            isPublic: true,
            contract: { scope: 'team' },
            reference,
        },
        {
            type: 'function',
            id: 'shop.OrderService.place',
            owner: 'shop.OrderService',
            name: 'place',
            isPublic: true,
            parameters: [{ name: 'id', types: ['int'], typeStr: 'int' }],
            returnTypes: ['none'],
            returnTypeStr: 'None',
            isConstructor: false,
            reference,
        },
        { type: 'class', id: 'int', name: 'int', isPublic: true, externalPackage: 'stdlib' },
        { type: 'supertype', subtype: 'shop.OrderService', supertype: 'abc.ABC' },
        { type: 'call_dependency', source: 'shop.OrderService.place', target: 'shop.Repo.save', reference },
    ],
};

function component(id: string, components: Component[] = []): Component {
    return {
        id,
        name: id,
        kind: 'service',
        scope: 'team',
        internal: false,
        external: false,
        origin: 'contract',
        closure: [{ id, name: id, members: [], reference }],
        implementation: [{ id: `${id}Impl`, reference }],
        components,
        uses: [{ target: 'sqlalchemy', kind: 'call', from: id, to: 'sqlalchemy.create_engine', reference }],
    };
}

const document: ComponentDocument = {
    formatVersion: '0.1',
    scopes: { developer: 10, team: 20, system: 30 },
    components: [component('shop.Orders', [component('shop.Repo')])],
    unassigned: [],
};

describe('fact file', () => {
    it('survives a JSON round trip', () => {
        expect(factFileSchema.parse(JSON.parse(JSON.stringify(factFile)))).toEqual(factFile);
    });

    it('rejects a contract on a function', () => {
        const fact = { ...factFile.facts[2], contract: { scope: 'team' } };
        expect(factFileSchema.safeParse({ ...factFile, facts: [fact] }).success).toBe(false);
    });

    it('rejects a usage without a code reference', () => {
        const fact = { type: 'call_dependency', source: 'a', target: 'b' };
        expect(factFileSchema.safeParse({ ...factFile, facts: [fact] }).success).toBe(false);
    });
});

describe('component document', () => {
    it('survives a JSON round trip with nested components', () => {
        expect(componentDocumentSchema.parse(JSON.parse(JSON.stringify(document)))).toEqual(document);
    });

    it('validates nested components', () => {
        const broken = { ...component('inner'), scope: undefined };
        const outer = { ...component('outer'), components: [broken] };
        expect(componentDocumentSchema.safeParse({ ...document, components: [outer] }).success).toBe(false);
    });
});

it('creates a JSON Schema for both formats, with named definitions', () => {
    const schemas = createJsonSchemas() as Record<string, { $defs: Record<string, unknown> }>;
    expect(schemas['fact-file.schema.json']?.$defs).toHaveProperty('ClassFact');
    expect(schemas['component-document.schema.json']?.$defs).toHaveProperty('Component');
});
