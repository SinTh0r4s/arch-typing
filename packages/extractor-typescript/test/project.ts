import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ClassFact, Fact, FactFile, FunctionFact, PropertyFact } from '@arch-typing/schema';
import { factFileSchema } from '@arch-typing/schema';
import { extractFacts } from '../src/index.js';

/** A stand-in for the installed decorator package. */
const DECORATORS = {
    'node_modules/@arch-typing/decorators/package.json': '{ "name": "@arch-typing/decorators", "types": "index.d.ts" }',
    'node_modules/@arch-typing/decorators/index.d.ts': ['contract', 'service', 'data', 'ambient']
        .map((name) => `export declare function ${name}(scope: string, options?: { internal?: boolean }): (value: any, context: any) => void;`)
        .join('\n'),
};

export class Extracted {
    constructor(readonly file: FactFile) {}

    get facts(): readonly Fact[] {
        return this.file.facts;
    }

    ids(type: Fact['type']): string[] {
        return this.facts.flatMap((fact) => ('id' in fact && fact.type === type && !fact.externalPackage ? fact.id : []));
    }

    class = (id: string) => this.#find('class', id) as ClassFact;
    function = (id: string) => this.#find('function', id) as FunctionFact;
    property = (id: string) => this.#find('property', id) as PropertyFact;

    /** What the code of a declaration calls or accesses, in order. */
    calls = (source: string) => this.#targets('call_dependency', source);
    accesses = (source: string) => this.#targets('access_dependency', source);

    supertypes(id: string): string[] {
        return this.facts.flatMap((fact) => (fact.type === 'supertype' && fact.subtype === id ? fact.supertype : []));
    }

    #find(type: Fact['type'], id: string): Fact {
        const found = this.facts.filter((fact) => 'id' in fact && fact.type === type && fact.id === id);
        if (found.length !== 1) throw new Error(`Found ${found.length} facts for the ${type} ${id}.`);
        return found[0]!;
    }

    #targets(type: 'call_dependency' | 'access_dependency', source: string): string[] {
        return this.facts.flatMap((fact) => (fact.type === type && fact.source === source ? fact.target : []));
    }
}

/** Extracts a project with the given files. A single text becomes the file `a.ts`. */
export function extract(files: string | Record<string, string>): Extracted {
    const root = mkdtempSync(join(tmpdir(), 'arch-typing-'));
    try {
        const all = {
            'tsconfig.json': JSON.stringify({
                compilerOptions: { target: 'es2023', module: 'nodenext', strict: true, types: [], jsx: 'preserve' },
                include: ['*.ts', '*.tsx'],
            }),
            'package.json': '{ "type": "module" }',
            ...DECORATORS,
            ...(typeof files === 'string' ? { 'a.ts': files } : files),
        };
        for (const [path, text] of Object.entries(all)) {
            mkdirSync(dirname(join(root, path)), { recursive: true });
            writeFileSync(join(root, path), text);
        }
        // Every result must follow the fact format.
        return new Extracted(factFileSchema.parse(extractFacts(root)));
    } finally {
        rmSync(root, { recursive: true, force: true });
    }
}
