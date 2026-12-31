import { service } from '@arch-typing/decorators';
import { Logger } from '../core/logger.js';
import type { PipelineConfig } from '../model/pipeline-config.js';
import type { Reading } from '../model/reading.js';
import type { Rejection } from '../model/rejection.js';
import { CsvSource } from './csv-source.js';
import { JsonLinesSource } from './json-lines-source.js';
import type { Source } from './source.js';

/** Reads the measurements from all input files. */
@service('system')
export class Ingestion {
    private readonly logger = new Logger('ingestion');
    private readonly sources: readonly Source[];
    private readonly rejected: Rejection[] = [];

    constructor(config: PipelineConfig) {
        this.sources = config.inputs.map((path) => this.open(path));
    }

    async load(): Promise<Reading[]> {
        const all: Reading[] = [];
        for (const source of this.sources) {
            const { readings, rejections } = await source.read();
            all.push(...readings);
            this.rejected.push(...rejections);
        }
        this.logger.info(`${all.length} readings from ${this.sources.length} files`);
        return all;
    }

    rejections(): readonly Rejection[] {
        return this.rejected;
    }

    private open(path: string): Source {
        return path.endsWith('.csv') ? new CsvSource(path) : new JsonLinesSource(path);
    }
}
