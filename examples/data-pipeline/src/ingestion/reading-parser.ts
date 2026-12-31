import { z } from 'zod';
import type { Reading } from '../model/reading.js';
import type { SourceContent } from './source.js';

const rawReadingSchema = z.object({
    station: z.string().min(1),
    time: z.iso.datetime(),
    temperature: z.coerce.number(),
    unit: z.enum(['celsius', 'fahrenheit']),
});

/** Turns raw fields into readings and keeps track of what does not fit. */
export class ReadingParser {
    constructor(private readonly file: string) {}

    parse(rows: readonly unknown[]): SourceContent {
        const readings: Reading[] = [];
        const rejections = [];
        for (const [index, row] of rows.entries()) {
            const result = rawReadingSchema.safeParse(row);
            if (result.success) {
                readings.push({ ...result.data, time: new Date(result.data.time) });
            } else {
                const [issue] = result.error.issues;
                rejections.push({ origin: `${this.file}, row ${index + 1}`, reason: `${issue?.path.join('.')}: ${issue?.message}` });
            }
        }
        return { readings, rejections };
    }
}
