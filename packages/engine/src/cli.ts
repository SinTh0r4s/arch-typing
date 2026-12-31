// Usage: pnpm infer <facts.json> [result.json] [--scope name=value]...
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { factFileSchema } from '@arch-typing/schema';
import { DEFAULT_SCOPES, inferComponents, type Scopes } from './index.js';

function fail(message: string): never {
    console.error(message);
    process.exit(1);
}

function parseScopes(entries: readonly string[]): Scopes {
    const scopes: Record<string, number> = { ...DEFAULT_SCOPES };
    for (const entry of entries) {
        const [, name, value] = entry.match(/^([^=]+)=(-?\d+)$/) ?? fail(`Expected --scope name=value, got "${entry}".`);
        scopes[name!] = Number(value);
    }
    return scopes;
}

const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    allowPositionals: true,
    options: { scope: { type: 'string', multiple: true, default: [] } },
});
const [input, output] = positionals;
if (input === undefined) fail('Usage: pnpm infer <facts.json> [result.json] [--scope name=value]...');

// INIT_CWD is the folder the command was typed in.
const locate = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

try {
    const facts = factFileSchema.safeParse(JSON.parse(readFileSync(locate(input), 'utf8')));
    if (!facts.success) {
        const issues = facts.error.issues.slice(0, 5).map(({ path, message }) => `  ${path.join('.')}: ${message}`);
        fail(`${input} is not a valid fact file.\n${issues.join('\n')}`);
    }
    const document = inferComponents(facts.data, { scopes: parseScopes(values.scope) });
    const json = `${JSON.stringify(document, null, 2)}\n`;
    if (output === undefined) process.stdout.write(json);
    else {
        writeFileSync(locate(output), json);
        console.error(`Wrote ${output}.`);
    }
} catch (error) {
    fail(error instanceof Error ? error.message : String(error));
}
