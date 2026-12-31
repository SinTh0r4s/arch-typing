import { mkdirSync, writeFileSync } from 'node:fs';
import { createJsonSchemas } from '../dist/index.js';

const outDir = new URL('../json-schema/', import.meta.url);
mkdirSync(outDir, { recursive: true });
for (const [name, schema] of Object.entries(createJsonSchemas())) {
    writeFileSync(new URL(name, outDir), JSON.stringify(schema, null, 2) + '\n');
}
