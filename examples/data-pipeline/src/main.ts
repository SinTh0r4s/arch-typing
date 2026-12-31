import { fileURLToPath } from 'node:url';
import { Pipeline } from './pipeline.js';

const locate = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const pipeline = new Pipeline({
    inputs: [locate('data/north.csv'), locate('data/south.jsonl')],
    outputFolder: locate('out'),
});
console.log((await pipeline.run()).describe());
