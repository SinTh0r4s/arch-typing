import { readFileSync } from 'node:fs';
import { type ComponentDocument, componentDocumentSchema } from '@arch-typing/schema';
import { describe, expect, it } from 'vitest';
import { buildGraph, type Filters, interfaceId, type Level, walk } from '../src/graph.js';
import { layoutGraph } from '../src/layout.js';

const document: ComponentDocument = componentDocumentSchema.parse(
    JSON.parse(readFileSync(new URL('../samples/webshop.json', import.meta.url), 'utf8')),
);
const components = [...walk(document.components)];
const all: Filters = { ambient: true, packages: true, standardLibrary: true };
const PAYMENT = 'shop.payment.PaymentService';
const levels = (level: Level): Level[] => [level, ...level.boxes.flatMap((box) => (box.inner ? levels(box.inner) : []))];
const everything = new Set(components.map((component) => component.id));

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
        const { boxes } = buildGraph(document, new Set(), all);
        expect(boxes.map((box) => box.id)).toEqual(document.components.map((component) => component.id));
        expect(boxes.every((box) => box.type === 'component')).toBe(true);
    });

    it('expands only the chosen component', () => {
        const { boxes } = buildGraph(document, new Set([PAYMENT]), all);
        expect(boxes.filter((box) => box.inner).map((box) => box.id)).toEqual([PAYMENT]);
        const payment = boxes.find((box) => box.id === PAYMENT)!;
        expect(payment.inner!.boxes.map((box) => box.type)).toEqual(['interface', ...payment.component.components.map(() => 'component')]);
    });

    it('draws uses of hidden inner components on the closed component', () => {
        const { edges } = buildGraph(document, new Set(), all);
        const edge = edges.find((edge) => edge.source === PAYMENT && edge.target === 'stripe');
        expect(edge?.uses.map((use) => use.from)).toEqual(['shop.payment.stripe.StripeGateway.capture']);
    });

    it('keeps the arrows outside the same when a component opens', () => {
        const arrows = (expanded: string[]) => buildGraph(document, new Set(expanded), all).edges.map(({ id, uses }) => [id, uses.length]);
        expect(arrows([...everything])).toEqual(arrows([]));
    });

    it('continues every arrow at a port with exactly the same uses', () => {
        const open = levels(buildGraph(document, everything, all));
        const edges = new Map(open.flatMap((level) => level.edges).map((edge) => [edge.id, edge]));
        let checked = 0;
        for (const level of open) {
            for (const port of level.ports) {
                const inside = level.edges.filter((edge) => edge.source === port.id || edge.target === port.id).flatMap((edge) => edge.uses);
                expect(new Set(inside)).toEqual(new Set(edges.get(port.edgeId)!.uses));
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(20);
        expect([...edges.values()].some((edge) => edge.source === interfaceId(PAYMENT))).toBe(true);
    });

    it('hides filtered components and their arrows', () => {
        const { boxes, edges } = buildGraph(document, new Set(), { ambient: false, packages: false, standardLibrary: false });
        expect(boxes.some((box) => box.component.external || box.component.kind === 'ambient')).toBe(false);
        const ids = new Set(boxes.map((box) => box.id));
        for (const edge of edges) expect(ids.has(edge.source) && ids.has(edge.target)).toBe(true);
    });
});

describe('layoutGraph', () => {
    it('connects every arrow to its box or port, also with nested expansion', async () => {
        const graph = buildGraph(document, everything, all);
        const layout = await layoutGraph(graph);
        const byId = new Map(layout.nodes.map((node) => [node.id, node]));
        expect(layout.nodes).toHaveLength(levels(graph).flatMap((level) => [...level.boxes, ...level.ports]).length);
        for (const { edge, points } of layout.edges) {
            for (const [id, point] of [[edge.source, points[0]!], [edge.target, points.at(-1)!]] as const) {
                const { absolute, width, height } = byId.get(id)!;
                expect(point.x).toBeGreaterThanOrEqual(absolute.x - 7);
                expect(point.x).toBeLessThanOrEqual(absolute.x + width + 7);
                expect(point.y).toBeGreaterThanOrEqual(absolute.y - 1);
                expect(point.y).toBeLessThanOrEqual(absolute.y + height + 1);
            }
            for (const [index, point] of points.slice(1).entries()) {
                const isStraight = Math.abs(point.x - points[index]!.x) < 0.1 || Math.abs(point.y - points[index]!.y) < 0.1;
                expect(isStraight, edge.id).toBe(true);
            }
        }
        for (const a of layout.nodes) {
            for (const b of layout.nodes) {
                if (a === b || a.parentId !== b.parentId || a.content.type === 'port' || b.content.type === 'port') continue;
                const apart =
                    a.absolute.x + a.width <= b.absolute.x || b.absolute.x + b.width <= a.absolute.x ||
                    a.absolute.y + a.height <= b.absolute.y || b.absolute.y + b.height <= a.absolute.y;
                expect(apart, `${a.id} and ${b.id}`).toBe(true);
            }
        }
    });

    it('keeps the arrangement around a component that opens', async () => {
        const arrange = async (expanded: string[]) => {
            const { nodes } = await layoutGraph(buildGraph(document, new Set(expanded), all));
            const boxes = nodes.filter((node) => node.parentId === undefined);
            return boxes.map((a) => boxes.filter((b) => b.absolute.x + b.width <= a.absolute.x).map((b) => b.id).sort());
        };
        expect(await arrange([PAYMENT, 'shop.ordering.OrderService'])).toEqual(await arrange([]));
    });
});
