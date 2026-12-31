import { writeFile } from 'node:fs/promises';
import type { DailySummary } from '../model/daily-summary.js';
import type { Sink } from './sink.js';

export class JsonSink implements Sink {
    constructor(private readonly path: string) {}

    async write(summaries: readonly DailySummary[]): Promise<void> {
        await writeFile(this.path, `${JSON.stringify(summaries, null, 2)}\n`);
    }
}
