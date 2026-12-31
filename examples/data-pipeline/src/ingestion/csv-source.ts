import { readFile } from 'node:fs/promises';
import { ReadingParser } from './reading-parser.js';
import type { Source, SourceContent } from './source.js';

export class CsvSource implements Source {
    constructor(private readonly path: string) {}

    async read(): Promise<SourceContent> {
        const [header = '', ...lines] = (await readFile(this.path, 'utf8')).trim().split(/\r?\n/);
        const names = this.split(header);
        const rows = lines.map((line) => {
            const values = this.split(line);
            return Object.fromEntries(names.map((name, index) => [name, values[index]]));
        });
        return new ReadingParser(this.path).parse(rows);
    }

    private split(line: string): string[] {
        return line.split(',').map((value) => value.trim());
    }
}
