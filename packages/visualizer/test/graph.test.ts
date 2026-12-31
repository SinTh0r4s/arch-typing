import { readFileSync } from 'node:fs';
import { type ComponentDocument, componentDocumentSchema } from '@arch-typing/schema';
import { describe, expect, it } from 'vitest';
import { buildGraph, type Filters, type GraphNode, interfaceId, walk } from '../src/graph.js';
import { layoutGraph } from '../src/layout.js';

const document: ComponentDocument = componentDocumentSchema.parse(
    JSON.parse(readFileSync(new URL('../samples/webshop.json', import.meta.url), 'utf8')),
);
const components = [...walk(document.components)];
const all: Filters = { ambient: true, packages: true, standardLibrary: true };
const PAYMENT = 'shop.payment.PaymentService';
const flatten = (nodes: GraphNode[]): GraphNode[] => nodes.flatMap((node) => [node, ...flatten(node.children)]);

describe('sample data', () => {
    it('has unique ids and no dangling references', () => {
        const ids = new Set(components.map((component) => component.id));
        expect(ids.size).toBe(components.length);
        for (const component of components) {
            for (const use of component.uses) expect(ids).toContain(use.target);
            for (const id of component.promotion?.usedBy ?? []) expect(ids).toContain(id);
        }
    });

    it('nests only narrower scopes', () => {
        for (const parent of components) {
            for (const child of parent.components) {
                expect(document.scopes[child.scope]).toBeLessThan(document.scopes[parent.scope]!);
            }
        }
    });
});

describe('buildGraph', () => {
    it('starts with the top level only', () => {
        const { nodes } = buildGraph(document, new Set(), all);
        expect(nodes.map((node) => node.id)).toEqual(document.components.map((component) => component.id));
        expect(nodes.every((node) => node.type === 'component')).toBe(true);
    });

    it('expands only the chosen component', () => {
        const { nodes } = buildGraph(document, new Set([PAYMENT]), all);
        expect(nodes.filter((node) => node.type === 'group').map((node) => node.id)).toEqual([PAYMENT]);
        const payment = nodes.find((node) => node.id === PAYMENT)!;
        expect(payment.children.map((node) => node.type)).toEqual(['interface', ...payment.component.components.map(() => 'component')]);
    });

    it('draws uses of hidden inner components on the closed component', () => {
        const { edges } = buildGraph(document, new Set(), all);
        const edge = edges.find((edge) => edge.source === PAYMENT && edge.target === 'stripe');
        expect(edge?.uses.map((use) => use.from)).toEqual(['shop.payment.stripe.StripeGateway.capture']);
    });

    it('keeps every use between different visible boxes', () => {
        const everything = new Set(components.map((component) => component.id));
        const graph = buildGraph(document, everything, all);
        const drawn = graph.edges.flatMap((edge) => edge.uses).length;
        expect(drawn).toBe(components.flatMap((component) => component.uses).length);
        expect(graph.edges.some((edge) => edge.source === interfaceId(PAYMENT))).toBe(true);
    });

    it('hides filtered components and their arrows', () => {
        const { nodes, edges } = buildGraph(document, new Set(), { ambient: false, packages: false, standardLibrary: false });
        expect(nodes.some((node) => node.component.external || node.component.kind === 'ambient')).toBe(false);
        const ids = new Set(nodes.map((node) => node.id));
        for (const edge of edges) expect(ids.has(edge.source) && ids.has(edge.target)).toBe(true);
    });
});

describe('layoutGraph', () => {
    it('places every box and routes every arrow, also with nested expansion', async () => {
        const graph = buildGraph(document, new Set(components.map((component) => component.id)), all);
        const layout = await layoutGraph(graph);
        expect(layout.nodes).toHaveLength(flatten(graph.nodes).length);
        expect(layout.edges.every((edge) => edge.points.length >= 2)).toBe(true);

        // Arrow coordinates must be on the same canvas as the boxes they connect.
        const byId = new Map(layout.nodes.map((placed) => [placed.node.id, placed]));
        for (const { edge, points } of layout.edges) {
            const source = byId.get(edge.source)!;
            const start = points[0]!;
            expect(start.x).toBeGreaterThanOrEqual(source.absolute.x - 1);
            expect(start.x).toBeLessThanOrEqual(source.absolute.x + source.width + 1);
            expect(start.y).toBeGreaterThanOrEqual(source.absolute.y - 1);
            expect(start.y).toBeLessThanOrEqual(source.absolute.y + source.height + 1);
        }
    });
});
