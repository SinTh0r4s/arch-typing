import { service } from '@arch-typing/decorators';
import type { DailySummary } from '../model/daily-summary.js';
import type { Reading } from '../model/reading.js';
import { RunningStatistics } from './running-statistics.js';

/** Summarizes the readings of each station for each day. */
@service('system')
export class Aggregation {
    summarize(readings: readonly Reading[]): DailySummary[] {
        const groups = new Map<string, { station: string; day: string; statistics: RunningStatistics }>();
        for (const { station, time, temperature } of readings) {
            const day = time.toISOString().slice(0, 10);
            const key = `${day} ${station}`;
            const group = groups.get(key) ?? { station, day, statistics: new RunningStatistics() };
            group.statistics.add(temperature);
            groups.set(key, group);
        }
        return [...groups.keys()].sort().map((key) => {
            const { station, day, statistics } = groups.get(key)!;
            return { station, day, ...statistics.result() };
        });
    }
}
