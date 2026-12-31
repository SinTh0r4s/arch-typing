import { readFileSync } from 'node:fs';
import { type Component, componentDocumentSchema, factFileSchema } from '@arch-typing/schema';
import { describe, expect, it } from 'vitest';
import { reduce } from '../src/graph.js';
import { inferComponents } from '../src/index.js';
import { call, code, freeFunction, grouping, inferAll, type TypeSketch } from './code.js';

const S = 'system';

describe('step 1, variant contracts', () => {
    it('gives every subtype of a contract its own closure, also indirect ones', () => {
        const found = inferAll(code({ A: { contract: S }, B: { extends: ['A'] }, C: { extends: ['B'] } }));
        expect([...found].map(([id, { origin }]) => [id, origin])).toEqual([['A', 'contract'], ['B', 'variant'], ['C', 'variant']]);
    });

    it('takes the highest scope, and is public if any contract is', () => {
        const found = inferAll(code({
            A: { contract: { scope: 'team', internal: true } },
            B: { contract: { scope: 'developer' } },
            Both: { extends: ['A', 'B'] },
            One: { extends: ['A'] },
        }));
        expect(found.get('Both')).toMatchObject({ scope: 'team', internal: false });
        expect(found.get('One')).toMatchObject({ scope: 'team', internal: true });
    });

    it('keeps the declaration of a contract that also extends another one', () => {
        const found = inferAll(code({ A: { contract: S }, B: { contract: 'team', extends: ['A'] } }));
        expect(found.get('B')).toMatchObject({ origin: 'contract', scope: 'team' });
    });
});

describe('steps 2 to 4, closures', () => {
    it('assigns what only one contract reaches, through any number of types', () => {
        expect(grouping(code({ A: { contract: S, exposes: ['X'] }, X: { exposes: ['Y'] }, Y: { exposes: ['X', 'A'] } }))).toEqual({ A: ['A', 'X', 'Y'] });
    });

    it('does not follow aliases or base classes', () => {
        const found = inferAll(code({ A: { contract: S, exposes: ['Name', 'X'] }, Name: { aliasOf: ['Real'] }, Real: {}, X: { extends: ['Base'] }, Base: {} }));
        expect(found.get('A')!.closure.map(({ id }) => id)).toEqual(['A', 'Name', 'X']);
    });

    it('promotes a type that two contracts reach', () => {
        const found = inferAll(code({
            A: { contract: S, exposes: ['X'] },
            B: { contract: { scope: 'team', internal: true }, exposes: ['X'] },
            X: {},
        }));
        expect(found.get('X')).toMatchObject({
            origin: 'promoted', scope: 'team', internal: true, promotion: { reason: 'shared signature', usedBy: ['A', 'B'] },
        });
    });

    it('avoids a promotion where a link was trimmed', () => {
        // A reaches C through B, so X belongs to C.
        expect(grouping(code({
            A: { contract: S, exposes: ['B', 'C', 'X'] }, B: { contract: S, exposes: ['C'] }, C: { contract: S, exposes: ['X'] }, X: {},
        }))).toEqual({ A: ['A'], B: ['B'], C: ['C', 'X'] });
    });

    it('promotes over a link that was kept', () => {
        expect(Object.keys(grouping(code({ A: { contract: S, exposes: ['B', 'X'] }, B: { contract: S, exposes: ['X'] }, X: {} })))).toEqual(['A', 'B', 'X']);
    });

    it('absorbs a promotion that another one with the same users reaches', () => {
        for (const shared of [['P'], ['P', 'Q'], ['P', 'Q', 'R']]) {
            expect(grouping(code({
                A: { contract: S, exposes: shared }, B: { contract: S, exposes: shared }, P: { exposes: ['Q'] }, Q: { exposes: ['R'] }, R: {},
            }))).toEqual({ A: ['A'], B: ['B'], P: ['P', 'Q', 'R'] });
        }
    });

    it('keeps a promotion that has another user', () => {
        expect(Object.keys(grouping(code({
            A: { contract: S, exposes: ['P'] }, B: { contract: S, exposes: ['P'] }, C: { contract: S, exposes: ['Q'] }, P: { exposes: ['Q'] }, Q: {},
        })))).toEqual(['A', 'B', 'C', 'P', 'Q']);
    });

    it('promotes a cycle of shared types once', () => {
        expect(grouping(code({
            A: { contract: S, exposes: ['Y'] }, B: { contract: S, exposes: ['X'] }, X: { exposes: ['Y'] }, Y: { exposes: ['Z'] }, Z: { exposes: ['X'] },
        }))).toEqual({ A: ['A'], B: ['B'], X: ['X', 'Y', 'Z'] });
    });
});

describe('transitive reduction', () => {
    const graph = (links: Record<string, string[]>) => new Map(Object.entries(links).map(([node, targets]) => [node, new Set(targets)]));

    it('trims links that a longer path covers', () => {
        expect(reduce(graph({ A: ['B', 'C', 'D'], B: ['C'], C: ['D'], D: [] })).trimmed).toEqual([['A', 'C'], ['A', 'D']]);
    });

    it('keeps every link inside a cycle', () => {
        const links = graph({ A: ['B', 'C'], B: ['C', 'A'], C: ['A', 'D'], D: [] });
        expect(reduce(links).kept).toEqual(links);
    });

    it('trims links around a cycle', () => {
        expect(reduce(graph({ A: ['B', 'D'], B: ['C'], C: ['B', 'D'], D: [] })).trimmed).toEqual([['A', 'D']]);
    });
});

describe('steps 5 and 6, implementations', () => {
    it('assigns hidden types to the one closure that creates them', () => {
        const found = inferAll(code({ A: { contract: S, creates: ['H'] }, H: { creates: ['Deep'] }, Deep: {} }));
        expect([...found.keys()]).toEqual(['A']);
        expect(found.get('A')!.closure.map(({ id }) => id)).toEqual(['A']);
        expect(found.get('A')!.implementation.map(({ id }) => id)).toEqual(['A.run', 'Deep', 'Deep.api', 'Deep.new', 'Deep.run', 'H', 'H.api', 'H.new', 'H.run']);
    });

    it('walks up through free functions', () => {
        expect(grouping(code({ A: { contract: S, calls: ['make'] }, H: {} }, [freeFunction('make'), call('make', 'H.new')]))).toEqual({ A: ['A', 'H'] });
    });

    it('promotes what two closures create, always as internal', () => {
        const found = inferAll(code({ A: { contract: S, creates: ['H'] }, B: { contract: 'team', creates: ['H'] }, H: {} }));
        expect(found.get('H')).toMatchObject({
            origin: 'promoted', scope: 'team', internal: true, promotion: { reason: 'shared implementation', usedBy: ['A', 'B'] },
        });
    });

    it('keeps what only a shared implementation creates inside it', () => {
        expect(grouping(code({ A: { contract: S, creates: ['H'] }, B: { contract: S, creates: ['H'] }, H: { creates: ['Deep'] }, Deep: {} }))).toEqual({
            A: ['A'], B: ['B'], H: ['Deep', 'H'],
        });
    });

    it('takes over the closures of the implementations where nothing is constructed', () => {
        expect(grouping(code({ A: { contract: S, creates: ['Impl'] }, Impl: { extends: ['Hidden'] }, Hidden: { static: true } }))).toEqual({ A: ['A', 'Hidden', 'Impl'] });
    });

    it('finds types with only static functions through their callers', () => {
        expect(grouping(code({ A: { contract: S, calls: ['Util.api'] }, Util: { static: true } }))).toEqual({ A: ['A', 'Util'] });
    });

    it('finds types created by a class that only a framework calls', () => {
        // Nobody calls Handler.run, but A creates the handler.
        expect(grouping(code({ A: { contract: S, creates: ['Handler'] }, Handler: { creates: ['H'] }, H: {} }))).toEqual({ A: ['A', 'H', 'Handler'] });
    });

    it('promotes only the root of unreached code', () => {
        const found = inferAll(code({ A: { contract: S }, Main: { creates: ['H'] }, H: { creates: ['Deep'] }, Deep: { creates: ['H'] } }));
        expect(found.get('Main')).toMatchObject({ types: ['Deep', 'H', 'Main'], scope: S, internal: false, promotion: { reason: 'unreached', usedBy: [] } });
        expect([...found.keys()]).toEqual(['A', 'Main']);
    });
});

describe('component document', () => {
    it('infers data from exposed properties, also inherited ones, and never infers ambient', () => {
        const found = inferAll(code({
            Service: { contract: S }, Data: { contract: S, properties: ['x'] }, More: { extends: ['Data'] },
            Log: { contract: { scope: S, kind: 'ambient' }, properties: ['x'] }, FileLog: { extends: ['Log'] },
        }));
        expect([...found].map(([id, { kind }]) => [id, kind])).toEqual([['Service', 'service'], ['Data', 'data'], ['More', 'data'], ['Log', 'ambient'], ['FileLog', 'data']].sort());
    });

    it('nests by scope, next to what is used together', () => {
        const found = inferAll(code({
            P: { contract: S, creates: ['T1', 'T2'] }, Other: { contract: S, creates: ['Everywhere'] },
            T1: { contract: 'team', creates: ['D', 'Shared'] }, T2: { contract: 'team', creates: ['Shared', 'Everywhere'] },
            D: { contract: 'developer' }, Shared: { contract: 'developer' }, Everywhere: { contract: 'team' },
            Unused: { extends: ['T1'] },
        }));
        const parents = Object.fromEntries([...found].map(([id, { parent }]) => [id, parent]));
        expect(parents).toEqual({ P: undefined, Other: undefined, T1: 'P', T2: 'P', D: 'T1', Shared: 'P', Everywhere: undefined, Unused: 'P' });
    });

    it('lists packages as components and records every kind of use', () => {
        const found = inferAll(code({
            A: { contract: S, exposes: ['lib.Client', 'B', 'unknown', 'none', 'lost'], extends: ['lib.Base'], creates: ['B'] },
            B: { contract: S }, 'lib.Client': { package: 'lib' }, 'lib.Base': { package: 'lib' },
        }));
        expect(found.get('lib')).toMatchObject({ origin: 'package', external: true, scope: S, types: ['lib.Base', 'lib.Client'] });
        expect(found.get('A')!.uses.map(({ kind, target, to }) => `${kind} ${target} ${to}`)).toEqual([
            'supertype lib lib.Base', 'signature B B', 'signature lib lib.Client', 'call B B.new',
        ]);
    });

    it('leaves free functions unassigned', () => {
        expect(inferComponents(code({ A: { contract: S } }, [freeFunction('slugify')])).unassigned.map(({ id }) => id)).toEqual(['slugify']);
    });

    it('accepts custom scopes and rejects unknown ones', () => {
        const facts = code({ A: { contract: 'department' } });
        expect(() => inferComponents(facts)).toThrow('department');
        expect(inferComponents(facts, { scopes: { team: 20, department: 25 } }).components[0]!.scope).toBe('department');
    });
});

describe('whole code bases', () => {
    const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
    const flatten = (components: readonly Component[]): Component[] => components.flatMap((component) => [component, ...flatten(component.components)]);

    it('finds the components of the sample web shop', () => {
        const result = inferComponents(factFileSchema.parse(read('../samples/webshop-facts.json')));
        const drawnByHand = componentDocumentSchema.parse(read('../../visualizer/samples/webshop.json'));
        const summary = (components: readonly Component[]) =>
            flatten(components).map(({ id, origin, promotion, closure }) => [id, origin, promotion?.reason, closure.map((type) => type.id)] as const).sort();
        expect(summary(result.components)).toEqual(summary(drawnByHand.components));
    });

    it('puts every type of random code in exactly one component, whatever the order of the facts', () => {
        let seed = 7;
        const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
        for (let round = 0; round < 300; round++) {
            const names = Array.from({ length: 3 + random(25) }, (_, index) => `T${index}`);
            const some = (limit: number) => Array.from({ length: random(limit) }, () => names[random(names.length)]!);
            const types: Record<string, TypeSketch> = Object.fromEntries(names.map((name) => [name, {
                exposes: some(4), creates: some(3), ...(random(6) === 0 && { extends: some(3) }), static: random(5) === 0,
                ...(random(4) === 0 && { contract: { scope: ['developer', 'team', S][random(3)]!, internal: random(3) === 0 } }),
            }]));
            const facts = code(types);
            const document = inferComponents(facts);
            componentDocumentSchema.parse(document);
            const found = [...inferAll(facts).values()].flatMap((component) => component.types).sort();
            expect(found).toEqual([...names].sort());
            const shuffled = facts.facts.map((fact) => ({ fact, order: random(1_000_000) })).sort((a, b) => a.order - b.order).map(({ fact }) => fact);
            expect(inferComponents({ ...facts, facts: shuffled })).toEqual(document);
        }
    });
});
