import type { Reading } from '../model/reading.js';
import type { CleaningStep } from './cleaning-step.js';

export class ConvertUnits implements CleaningStep {
    apply(reading: Reading): Reading {
        if (reading.unit === 'celsius') return reading;
        return { ...reading, temperature: ((reading.temperature - 32) * 5) / 9, unit: 'celsius' };
    }
}
