import { describe, expect, it } from 'vitest';
import { extract } from './project.js';

describe('declarations', () => {
    it('finds classes, members and functions with their owner and visibility', () => {
        const code = extract(`
            export class Shop {
                name = 'x';
                private stock = 1;
                #secret = 2;
                static async open(): Promise<Shop> { return new Shop(); }
                get size() { return 1; }
                set size(value: number) {}
                protected close = () => {};
            }
            function helper() {}
            export const run = () => {};
            export const limit = 3;
        `);
        expect(code.ids('namespace')).toEqual(['a']);
        expect(code.ids('class')).toEqual(['a.Shop']);
        expect(code.ids('property')).toEqual(['a.Shop.name', 'a.Shop.stock', 'a.Shop.#secret', 'a.Shop.size', 'a.limit']);
        expect(code.ids('function')).toEqual(['a.Shop.constructor', 'a.Shop.open', 'a.Shop.close', 'a.helper', 'a.run']);
        expect(code.class('a.Shop')).toMatchObject({ owner: 'a', isPublic: true });
        expect(code.function('a.Shop.open')).toMatchObject({ owner: 'a.Shop', isStatic: true, isAsync: true, isPublic: true });
        expect(code.function('a.Shop.close').isPublic).toBe(false);
        expect(code.property('a.Shop.stock').isPublic).toBe(false);
        expect(code.property('a.Shop.#secret').isPublic).toBe(false);
        expect(code.function('a.helper').isPublic).toBe(false);
        expect(code.function('a.run').isPublic).toBe(true);
        expect(code.property('a.limit').isPublic).toBe(true);
    });

    it('gives parameter properties to the class', () => {
        const code = extract('export class A { constructor(readonly name: string, private size: number, other: string) {} }');
        expect(code.ids('property')).toEqual(['a.A.name', 'a.A.size']);
        expect(code.property('a.A.name')).toMatchObject({ owner: 'a.A', isPublic: true });
        expect(code.property('a.A.size').isPublic).toBe(false);
        expect(code.function('a.A.constructor').parameters.map(({ name }) => name)).toEqual(['name', 'size', 'other']);
    });

    it('merges overloads and interface parts', () => {
        const code = extract(`
            export interface A { x: string }
            export interface A { y: string }
            export function f(a: string): string;
            export function f(a: number): number;
            export function f(a: any): any { return a; }
        `);
        expect(code.ids('class')).toEqual(['a.A']);
        expect(code.ids('property')).toEqual(['a.A.x', 'a.A.y']);
        expect(code.function('a.f').returnTypes).toEqual(['stdlib.number', 'stdlib.string', 'unknown']);
        expect(code.function('a.f').parameters).toHaveLength(1);
    });

    it('keeps local functions and same names apart', () => {
        const code = extract(`
            export function f(x: boolean) {
                if (x) { const g = () => 1; g(); } else { const g = () => 2; g(); }
            }
            export interface Color { name: string }
            export const Color = { name: 'red' };
        `);
        expect(code.ids('function')).toEqual(['a.f', 'a.f.g', 'a.f.g#2']);
        expect(code.calls('a.f')).toEqual(['a.f.g', 'a.f.g#2']);
        expect(code.function('a.f.g').isPublic).toBe(false);
        expect(code.ids('property')).toEqual(['a.Color.name', 'a.Color#value']);
    });

    it('turns object types into classes and other aliases into aliases', () => {
        const code = extract(`
            export type Point = { x: number; move: (by: number) => void };
            export type Points = Point[];
            export enum Mode { On, Off }
        `);
        expect(code.class('a.Point').aliasOf).toBeUndefined();
        expect(code.ids('property')).toContain('a.Point.x');
        expect(code.ids('function')).toEqual(['a.Point.move']);
        expect(code.class('a.Points').aliasOf).toEqual(['a.Point', 'stdlib.Array']);
        expect(code.ids('property')).toContain('a.Mode.On');
    });

    it('counts lines and columns from 1', () => {
        const code = extract('/** Text. */\nexport class A {\n}\n');
        expect(code.class('a.A').reference).toEqual({ file: 'a.ts', startLine: 2, startColumn: 1, endLine: 3, endColumn: 2 });
    });
});

describe('types', () => {
    it('collects every part of written and inferred types', () => {
        const code = extract(`
            export class A {}
            export class B {}
            export type Id = string;
            export function written(a: Map<Id, A[]>, b?: B | null): void {}
            export function inferred(a: A) { return [{ a, b: new B() }]; }
            export function generic<T extends A>(value: T): T { return value; }
        `);
        const { parameters, returnTypes } = code.function('a.written');
        expect(parameters[0]).toMatchObject({ types: ['a.A', 'a.Id', 'stdlib.Array', 'stdlib.Map'], typeStr: 'Map<Id, A[]>' });
        expect(parameters[1]).toEqual({ name: 'b', types: ['a.B', 'none'], typeStr: 'B | null' });
        expect(returnTypes).toEqual(['none']);
        expect(code.function('a.inferred').returnTypes).toEqual(['a.A', 'a.B', 'stdlib.Array']);
        expect(code.function('a.generic').returnTypes).toEqual(['a.A']);
    });

    it('links supertypes to the real class behind an alias or import', () => {
        const code = extract({
            'a.ts': `import { type Named, Base as Parent } from './b.js';
                export class A extends Parent implements Named { name = ''; }`,
            'b.ts': 'export class Base {}\ninterface Thing { name: string }\nexport type Named = Thing;',
        });
        expect(code.supertypes('a.A')).toEqual(['b.Base', 'b.Thing']);
    });
});

describe('usages', () => {
    it('leads constructor calls to constructors, also implicit ones', () => {
        const code = extract({
            'a.ts': `import { Late } from './b.js';
                class Base { constructor(x: number) {} }
                class Explicit extends Base { constructor() { super(1); } }
                class Implicit extends Base {}
                class Early extends Late {}
                export function make() { new Explicit(); new Implicit(1); new Map(); }`,
            'b.ts': 'export class Late {}',
        });
        expect(code.calls('a.make')).toEqual(['a.Explicit.constructor', 'a.Implicit.constructor', 'stdlib.Map']);
        expect(code.calls('a.Explicit.constructor')).toEqual(['a.Base.constructor']);
        expect(code.calls('a.Implicit.constructor')).toEqual(['a.Base.constructor']);
        expect(code.calls('a.Early.constructor')).toEqual(['b.Late.constructor']);
    });

    it('treats object literals as constructor calls of the expected type', () => {
        const code = extract(`
            interface Options { size: number }
            type Shape = { kind: 'circle'; radius: number } | Options;
            export function f(options: Options) {}
            export function g(): Shape { f({ size: 1 }); return { size: 2 }; }
            export function h() { return { size: 3 }; }
        `);
        expect(code.calls('a.g')).toEqual(['a.f', 'a.Options.{}', 'a.Options.{}']);
        expect(code.calls('a.h')).toEqual([]);
        expect(code.function('a.Options.{}')).toMatchObject({ owner: 'a.Options', isConstructor: true, isPublic: false });
    });

    it('assigns field values to the constructor and static ones to the class', () => {
        const code = extract(`
            const make = () => 1;
            export class A {
                x = make();
                static y = make();
                static { make(); }
                handler = () => make();
            }
            make();
        `);
        expect(code.calls('a.A.constructor')).toEqual(['a.make']);
        expect(code.calls('a.A')).toEqual(['a.make', 'a.make']);
        expect(code.calls('a.A.handler')).toEqual(['a.make']);
        expect(code.calls('a')).toEqual(['a.make']);
    });

    it('finds accesses to properties, constants, enums and functions used as values', () => {
        const code = extract(`
            export enum Mode { On }
            export interface User { name: string; age: number }
            const limit = 3;
            function check() {}
            export function f(user: User, list: (() => void)[]) {
                const { age } = user;
                const local = user.name;
                list.push(check);
                return [local, age, limit, Mode.On, { limit }];
            }
        `);
        expect(code.accesses('a.f')).toEqual(['a.User.age', 'a.User.name', 'a.check', 'a.limit', 'a.Mode.On', 'a.limit']);
        expect(code.calls('a.f')).toEqual(['stdlib.Array.push']);
    });

    it('calls the declared member, not its implementations', () => {
        const code = extract(`
            export interface Sink { write(): void }
            class File implements Sink { write() {} }
            export function f(sink: Sink) { sink.write(); }
            export function g() { const sink: Sink = new File(); sink.write(); }
        `);
        expect(code.calls('a.f')).toEqual(['a.Sink.write']);
        expect(code.calls('a.g')).toEqual(['a.File.constructor', 'a.Sink.write']);
    });

    it('finds components used in JSX', () => {
        const code = extract({
            'a.tsx': `declare global { namespace JSX { interface Element {} interface IntrinsicElements { div: {} } } }
                function Card(props: { title: string }): JSX.Element { return <div />; }
                export function Page() { return <Card title="x" />; }`,
        });
        expect(code.calls('a.Page')).toEqual(['a.Card']);
    });

    it('describes external declarations by package only', () => {
        const code = extract({
            'a.ts': "import { Client } from 'some-lib';\nexport function f(client: Client) { client.send('x'); }",
            'node_modules/some-lib/package.json': '{ "name": "some-lib", "types": "index.d.ts" }',
            'node_modules/some-lib/index.d.ts': 'export class Client { send(text: string): Response2; unused(): void }\nexport class Response2 {}',
        });
        expect(code.calls('a.f')).toEqual(['some-lib.Client.send']);
        expect(code.class('some-lib.Client')).toEqual({
            type: 'class', id: 'some-lib.Client', name: 'Client', isPublic: true, externalPackage: 'some-lib',
        });
        expect(code.facts.some((fact) => 'id' in fact && fact.id.includes('Response2'))).toBe(false);
    });
});

describe('contracts', () => {
    it('reads decorators', () => {
        const code = extract(`
            import { ambient, data, service as offers } from '@arch-typing/decorators';
            import * as arch from '@arch-typing/decorators';
            @offers('system') export class A {}
            @data('team', { internal: true }) class B {}
            @ambient('system', { internal: false }) class C {}
            @arch.contract('team') class D {}
            class E {}
        `);
        const contracts = ['A', 'B', 'C', 'D', 'E'].map((name) => code.class(`a.${name}`).contract);
        expect(contracts).toEqual([
            { kind: 'service', scope: 'system' },
            { kind: 'data', scope: 'team', internal: true },
            { kind: 'ambient', scope: 'system', internal: false },
            { scope: 'team' },
            undefined,
        ]);
        // They only mark the types, so they are not part of the architecture.
        expect(code.facts.some((fact) => 'externalPackage' in fact && fact.externalPackage === '@arch-typing/decorators')).toBe(false);
    });

    it('reads comments on types', () => {
        const code = extract(`
            /** Sends mail. @service team internal */
            export interface A { send(): void }
            /**
             * Text.
             * @data system
             */
            export type B = { x: string };
            /** @contract is explained elsewhere */
            export interface C {}
            /** @deprecated */
            export interface D {}
        `);
        expect(code.class('a.A').contract).toEqual({ kind: 'service', scope: 'team', internal: true });
        expect(code.class('a.B').contract).toEqual({ kind: 'data', scope: 'system' });
        expect(code.class('a.C').contract).toBeUndefined();
        expect(code.class('a.D').contract).toBeUndefined();
    });

    it('ignores decorators of other packages and rejects computed scopes', () => {
        expect(extract("const service = (scope: string) => (value: any, context: any) => {};\n@service('team') class A {}").class('a.A').contract).toBeUndefined();
        expect(() => extract("import { service } from '@arch-typing/decorators';\nconst scope = 'team' as string;\n@service(scope) class A {}")).toThrow(/a\.ts:3: @service needs its scope/);
    });
});
