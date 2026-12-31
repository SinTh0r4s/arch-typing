/** Celsius after cleaning. */
export type TemperatureUnit = 'celsius' | 'fahrenheit';

/**
 * One measurement of a weather station.
 * @data system
 */
export interface Reading {
    readonly station: string;
    readonly time: Date;
    readonly temperature: number;
    readonly unit: TemperatureUnit;
}
