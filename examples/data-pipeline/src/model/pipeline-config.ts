/**
 * Where to read from and write to.
 * @data system
 */
export interface PipelineConfig {
    readonly inputs: readonly string[];
    readonly outputFolder: string;
}
