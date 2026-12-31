/** `developer`, `team`, `system`, or a scope that the project defines itself. */
export type Scope = 'developer' | 'team' | 'system' | (string & {});

export interface ContractOptions {
    /** Only components inside the same parent may use it. */
    internal?: boolean;
}

/** Fits standard decorators and the older `experimentalDecorators`. */
export type ContractDecorator = (target: abstract new (...parameters: never) => unknown, context?: unknown) => void;

type MarkContract = (scope: Scope, options?: ContractOptions) => ContractDecorator;

// The decorators do nothing at runtime. The extractor reads them from the source code.
const mark: MarkContract = () => () => {};

/** Marks a class as a contract. The engine infers whether it is a service or data. */
export const contract: MarkContract = mark;

/** Marks a class that does something. */
export const service: MarkContract = mark;

/** Marks a class that holds data and moves through the program. */
export const data: MarkContract = mark;

/** Marks a class that is present everywhere, such as a logger. */
export const ambient: MarkContract = mark;
