import { z } from 'zod';

/** Lines and columns count from 1. `file` is relative to the project root. */
export const codeReferenceSchema = z
    .strictObject({
        file: z.string().min(1),
        startLine: z.int().positive(),
        startColumn: z.int().positive(),
        endLine: z.int().positive(),
        endColumn: z.int().positive(),
    })
    .meta({ id: 'CodeReference' });
export type CodeReference = z.infer<typeof codeReferenceSchema>;

/** Id of a declaration: its fully qualified name, plus the signature where overloads share a name. */
export const declarationIdSchema = z.string().min(1);

/** The type is not known, such as `Any` in Python. Needs no declaration. */
export const UNKNOWN_TYPE = 'unknown';
/** No value, such as `None` in Python. Needs no declaration. */
export const NONE_TYPE = 'none';

/** Ids of all types involved, flat: union members, containers and their arguments, generic bounds. */
export const typeIdsSchema = z.array(declarationIdSchema);

/** The `externalPackage` of everything in the language's standard library. */
export const STANDARD_LIBRARY_PACKAGE = 'stdlib';

export const contractKindSchema = z.enum(['service', 'data', 'ambient']);
export type ContractKind = z.infer<typeof contractKindSchema>;

/** The git commit that the code references belong to. */
export const revisionSchema = z.string().min(1);

export const parameterSchema = z
    .strictObject({
        name: z.string(),
        types: typeIdsSchema,
        typeStr: z.string(),
    })
    .meta({ id: 'Parameter' });
export type Parameter = z.infer<typeof parameterSchema>;
