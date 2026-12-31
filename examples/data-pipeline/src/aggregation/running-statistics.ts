/** Collects numbers without keeping them. */
export class RunningStatistics {
    private count = 0;
    private sum = 0;
    private lowest = Infinity;
    private highest = -Infinity;

    add(value: number): void {
        this.count++;
        this.sum += value;
        this.lowest = Math.min(this.lowest, value);
        this.highest = Math.max(this.highest, value);
    }

    result(): { minimum: number; maximum: number; mean: number; readings: number } {
        const mean = Math.round((this.sum / this.count) * 10) / 10;
        return { minimum: this.lowest, maximum: this.highest, mean, readings: this.count };
    }
}
