/**
 * The temperatures of one station on one day, in Celsius.
 * @data system
 */
export interface DailySummary {
    readonly station: string;
    readonly day: string;
    readonly minimum: number;
    readonly maximum: number;
    readonly mean: number;
    readonly readings: number;
}
