// Runs the whole chain: reads the facts of a project, derives its components, and shows them.
// Usage: pnpm analyze <folder or tsconfig.json> [--scope name=value]... [--no-open]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values, positionals } = parseArgs({
    args: process.argv.slice(2).filter((arg) => arg !== '--'),
    allowPositionals: true,
    options: { scope: { type: 'string', multiple: true, default: [] }, 'no-open': { type: 'boolean', default: false } },
});
if (positionals.length !== 1) {
    console.error('Usage: pnpm analyze <folder or tsconfig.json> [--scope name=value]... [--no-open]');
    process.exit(1);
}

function run(script, ...args) {
    const { status } = spawnSync(process.execPath, [fileURLToPath(new URL(`../packages/${script}`, import.meta.url)), ...args], { stdio: 'inherit' });
    if (status !== 0) process.exit(status ?? 1);
}

// INIT_CWD is the folder the command was typed in.
const input = resolve(process.env.INIT_CWD ?? process.cwd(), positionals[0]);
if (!existsSync(input)) {
    console.error(`File not found: ${input}`);
    process.exit(1);
}
const results = join(statSync(input).isDirectory() ? input : dirname(input), '.arch-typing');
mkdirSync(results, { recursive: true });
const facts = join(results, 'facts.json');
const components = join(results, 'components.json');

run('extractor-typescript/dist/cli.js', input, facts);
run('engine/dist/cli.js', facts, components, ...values.scope.flatMap((scope) => ['--scope', scope]));
run('visualizer/scripts/start.mjs', components, ...(values['no-open'] ? ['--no-open'] : []));
