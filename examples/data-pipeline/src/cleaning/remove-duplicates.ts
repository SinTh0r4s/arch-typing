import type { Reading } from '../model/reading.js';
import type { Rejection } from '../model/rejection.js';
import type { CleaningStep } from './cleaning-step.js';

export class RemoveDuplicates implements CleaningStep {
    private readonly seen = new Set<string>();

    apply(reading: Reading): Reading | Rejection {
        const key = `${reading.station} ${reading.time.toISOString()}`;
        if (this.seen.has(key)) return { origin: reading.station, reason: `second reading at ${reading.time.toISOString()}` };
        this.seen.add(key);
        return reading;
    }
}
