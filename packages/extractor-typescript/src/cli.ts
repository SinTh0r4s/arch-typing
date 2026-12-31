// Usage: pnpm extract <folder or tsconfig.json> [facts.json]
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractFacts } from './index.js';

const [input, output] = process.argv.slice(2).filter((arg) => arg !== '--');
if (input === undefined) {
    console.error('Usage: pnpm extract <folder or tsconfig.json> [facts.json]');
    process.exit(1);
}

// INIT_CWD is the folder the command was typed in.
const locate = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

try {
    const file = extractFacts(locate(input));
    if (!file.facts.some((fact) => fact.type === 'class' && fact.contract)) {
        console.error('Warning: found no contracts. Mark some types with decorators or comments, or no components can be derived.');
    }
    const json = `${JSON.stringify(file, null, 2)}\n`;
    if (output === undefined) process.stdout.write(json);
    else {
        writeFileSync(locate(output), json);
        console.error(`Wrote ${file.facts.length} facts to ${output}.`);
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
}
