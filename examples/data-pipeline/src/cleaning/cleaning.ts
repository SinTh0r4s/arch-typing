import { service } from '@arch-typing/decorators';
import { Logger } from '../core/logger.js';
import type { Reading } from '../model/reading.js';
import type { Rejection } from '../model/rejection.js';
import type { CleaningStep } from './cleaning-step.js';
import { ConvertUnits } from './convert-units.js';
import { DropImplausible } from './drop-implausible.js';
import { RemoveDuplicates } from './remove-duplicates.js';

/** Drops readings that cannot be trusted and brings the others into one unit. */
@service('system')
export class Cleaning {
    private readonly logger = new Logger('cleaning');
    private readonly steps: readonly CleaningStep[] = [new ConvertUnits(), new DropImplausible(-60, 60), new RemoveDuplicates()];
    private readonly rejected: Rejection[] = [];

    clean(readings: readonly Reading[]): Reading[] {
        const cleaned = readings.flatMap((reading) => this.applyAll(reading) ?? []);
        this.logger.info(`${cleaned.length} of ${readings.length} readings kept`);
        return cleaned;
    }

    rejections(): readonly Rejection[] {
        return this.rejected;
    }

    private applyAll(reading: Reading): Reading | undefined {
        let current = reading;
        for (const step of this.steps) {
            const result = step.apply(current);
            if ('reason' in result) {
                this.rejected.push(result);
                return undefined;
            }
            current = result;
        }
        return current;
    }
}
