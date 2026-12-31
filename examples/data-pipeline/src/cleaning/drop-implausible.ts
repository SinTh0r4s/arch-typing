import type { Reading } from '../model/reading.js';
import type { Rejection } from '../model/rejection.js';
import type { CleaningStep } from './cleaning-step.js';

/** Expects Celsius. */
export class DropImplausible implements CleaningStep {
    constructor(
        private readonly minimum: number,
        private readonly maximum: number,
    ) {}

    apply(reading: Reading): Reading | Rejection {
        if (reading.temperature >= this.minimum && reading.temperature <= this.maximum) return reading;
        return { origin: reading.station, reason: `${reading.temperature} degrees is not plausible` };
    }
}
