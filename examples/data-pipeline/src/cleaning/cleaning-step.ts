import type { Reading } from '../model/reading.js';
import type { Rejection } from '../model/rejection.js';

/**
 * One rule that every reading has to pass.
 * @service team internal
 */
export interface CleaningStep {
    /** Returns the reading, changed if needed, or the reason why it is dropped. */
    apply(reading: Reading): Reading | Rejection;
}
