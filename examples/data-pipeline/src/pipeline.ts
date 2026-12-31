import { service } from '@arch-typing/decorators';
import { Aggregation } from './aggregation/aggregation.js';
import { Cleaning } from './cleaning/cleaning.js';
import { Ingestion } from './ingestion/ingestion.js';
import type { PipelineConfig } from './model/pipeline-config.js';
import { RunReport } from './model/run-report.js';
import { Publishing } from './publishing/publishing.js';

/** Runs all stages from the input files to the published summaries. */
@service('system')
export class Pipeline {
    private readonly ingestion: Ingestion;
    private readonly cleaning = new Cleaning();
    private readonly aggregation = new Aggregation();
    private readonly publishing: Publishing;

    constructor(config: PipelineConfig) {
        this.ingestion = new Ingestion(config);
        this.publishing = new Publishing(config);
    }

    async run(): Promise<RunReport> {
        const readings = await this.ingestion.load();
        const summaries = this.aggregation.summarize(this.cleaning.clean(readings));
        await this.publishing.publish(summaries);
        return new RunReport(summaries.length, [...this.ingestion.rejections(), ...this.cleaning.rejections()]);
    }
}
