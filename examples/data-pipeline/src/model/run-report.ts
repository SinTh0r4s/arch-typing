import { data } from '@arch-typing/decorators';
import type { Rejection } from './rejection.js';

/** What happened in one run. */
@data('system')
export class RunReport {
    constructor(
        readonly summaries: number,
        readonly rejections: readonly Rejection[],
    ) {}

    describe(): string {
        const reasons = this.rejections.map(({ origin, reason }) => `  ${origin}: ${reason}`);
        return [`${this.summaries} daily summaries, ${reasons.length} rejected readings`, ...reasons].join('\n');
    }
}
