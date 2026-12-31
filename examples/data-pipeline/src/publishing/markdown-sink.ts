import { writeFile } from 'node:fs/promises';
import type { DailySummary } from '../model/daily-summary.js';
import type { Sink } from './sink.js';

export class MarkdownSink implements Sink {
    constructor(private readonly path: string) {}

    async write(summaries: readonly DailySummary[]): Promise<void> {
        const rows = summaries.map((summary) => this.row(summary));
        await writeFile(this.path, ['| Day | Station | Min | Max | Mean |', '| --- | --- | --- | --- | --- |', ...rows, ''].join('\n'));
    }

    private row({ day, station, minimum, maximum, mean }: DailySummary): string {
        return `| ${[day, station, minimum.toFixed(1), maximum.toFixed(1), mean.toFixed(1)].join(' | ')} |`;
    }
}
