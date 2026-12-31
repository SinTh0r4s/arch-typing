import type { Reading } from '../model/reading.js';
import type { Rejection } from '../model/rejection.js';

/** Everything that was found in one file. */
export interface SourceContent {
    readonly readings: readonly Reading[];
    readonly rejections: readonly Rejection[];
}

/**
 * Reads one file format.
 * @service team internal
 */
export interface Source {
    read(): Promise<SourceContent>;
}
