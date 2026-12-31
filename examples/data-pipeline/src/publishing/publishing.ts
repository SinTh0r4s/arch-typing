import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { service } from '@arch-typing/decorators';
import { Logger } from '../core/logger.js';
import type { DailySummary } from '../model/daily-summary.js';
import type { PipelineConfig } from '../model/pipeline-config.js';
import { JsonSink } from './json-sink.js';
import { MarkdownSink } from './markdown-sink.js';
import type { Sink } from './sink.js';

/** Writes the summaries in every output format. */
@service('system')
export class Publishing {
    private readonly logger = new Logger('publishing');
    private readonly sinks: readonly Sink[];

    constructor(private readonly config: PipelineConfig) {
        this.sinks = [
            new JsonSink(join(config.outputFolder, 'summaries.json')),
            new MarkdownSink(join(config.outputFolder, 'summaries.md')),
        ];
    }

    async publish(summaries: readonly DailySummary[]): Promise<void> {
        await mkdir(this.config.outputFolder, { recursive: true });
        for (const sink of this.sinks) await sink.write(summaries);
        this.logger.info(`${summaries.length} summaries written to ${this.config.outputFolder}`);
    }
}
