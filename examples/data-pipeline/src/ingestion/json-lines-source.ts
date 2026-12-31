import { readFile } from 'node:fs/promises';
import { ReadingParser } from './reading-parser.js';
import type { Source, SourceContent } from './source.js';

export class JsonLinesSource implements Source {
    constructor(private readonly path: string) {}

    async read(): Promise<SourceContent> {
        const lines = (await readFile(this.path, 'utf8')).trim().split(/\r?\n/);
        return new ReadingParser(this.path).parse(lines.map((line) => JSON.parse(line)));
    }
}
