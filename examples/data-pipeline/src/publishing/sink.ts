import type { DailySummary } from '../model/daily-summary.js';

/**
 * Writes one output format.
 * @service team internal
 */
export interface Sink {
    write(summaries: readonly DailySummary[]): Promise<void>;
}
