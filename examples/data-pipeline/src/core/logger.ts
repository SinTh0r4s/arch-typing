import { ambient } from '@arch-typing/decorators';

@ambient('system')
export class Logger {
    constructor(private readonly area: string) {}

    info(message: string): void {
        console.log(`[${this.area}] ${message}`);
    }
}
