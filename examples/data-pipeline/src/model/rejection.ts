/** Input that did not make it through the pipeline. */
export interface Rejection {
    readonly origin: string;
    readonly reason: string;
}
