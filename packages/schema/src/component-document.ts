import { z } from 'zod';
import {
    codeReferenceSchema,
    contractKindSchema,
    declarationIdSchema,
    parameterSchema,
    revisionSchema,
    typeIdsSchema,
} from './common.js';

export const COMPONENT_DOCUMENT_VERSION = '0.1';

/** Reference is missing only for external code without source. */
export const codeElementSchema = z
    .strictObject({ id: declarationIdSchema, reference: codeReferenceSchema.optional() })
    .meta({ id: 'CodeElement' });
export type CodeElement = z.infer<typeof codeElementSchema>;

export const functionSignatureSchema = z
    .strictObject({
        type: z.literal('function'),
        id: declarationIdSchema,
        name: z.string(),
        parameters: z.array(parameterSchema),
        returnTypes: typeIdsSchema,
        returnTypeStr: z.string(),
        isConstructor: z.boolean(),
        reference: codeReferenceSchema.optional(),
    })
    .meta({ id: 'FunctionSignature' });
export type FunctionSignature = z.infer<typeof functionSignatureSchema>;

export const propertySignatureSchema = z
    .strictObject({
        type: z.literal('property'),
        id: declarationIdSchema,
        name: z.string(),
        types: typeIdsSchema,
        typeStr: z.string(),
        reference: codeReferenceSchema.optional(),
    })
    .meta({ id: 'PropertySignature' });
export type PropertySignature = z.infer<typeof propertySignatureSchema>;

/** A type in a closure with its public members. */
export const typeSignatureSchema = z
    .strictObject({
        id: declarationIdSchema,
        name: z.string(),
        aliasOf: typeIdsSchema.optional(),
        members: z.array(z.discriminatedUnion('type', [functionSignatureSchema, propertySignatureSchema])),
        reference: codeReferenceSchema.optional(),
    })
    .meta({ id: 'TypeSignature' });
export type TypeSignature = z.infer<typeof typeSignatureSchema>;

/** One place in the code where a component uses another. */
export const useSchema = z
    .strictObject({
        /** Id of the used component. */
        target: z.string().min(1),
        kind: z.enum(['signature', 'supertype', 'call', 'access']),
        from: declarationIdSchema,
        to: declarationIdSchema,
        reference: codeReferenceSchema,
    })
    .meta({ id: 'Use' });
export type Use = z.infer<typeof useSchema>;

export const promotionSchema = z
    .strictObject({
        reason: z.enum(['shared signature', 'shared implementation', 'unreached']),
        /** Ids of the components whose use caused the promotion. */
        usedBy: z.array(z.string().min(1)),
    })
    .meta({ id: 'Promotion' });
export type Promotion = z.infer<typeof promotionSchema>;

const componentFieldsSchema = z.strictObject({
    /** Id of the root type, or the package name for a package component. */
    id: z.string().min(1),
    name: z.string(),
    /** Absent on package components. */
    kind: contractKindSchema.optional(),
    scope: z.string().min(1),
    internal: z.boolean(),
    /** Standard library or third-party code. */
    external: z.boolean(),
    origin: z.enum(['contract', 'variant', 'promoted', 'package']),
    /** Only when origin is `promoted`. */
    promotion: promotionSchema.optional(),
    closure: z.array(typeSignatureSchema),
    /** The code hidden behind the closure. */
    implementation: z.array(codeElementSchema),
    uses: z.array(useSchema),
});

// Written out because TypeScript loses the recursive type in the generated declaration file.
export interface Component extends z.infer<typeof componentFieldsSchema> {
    /** Components inside this one. */
    components: Component[];
}

export const componentSchema: z.ZodType<Component> = componentFieldsSchema
    .extend({
        get components() {
            return z.array(componentSchema);
        },
    })
    .meta({ id: 'Component' });

export const componentDocumentSchema = z
    .strictObject({
        formatVersion: z.literal(COMPONENT_DOCUMENT_VERSION),
        revision: revisionSchema.optional(),
        /** Scope names and the integers that order them, such as `{ developer: 10, team: 20, system: 30 }`. */
        scopes: z.record(z.string(), z.int()),
        /** Top-level components. All others are nested inside them. */
        components: z.array(componentSchema),
        /** Code that belongs to no component, such as free functions. */
        unassigned: z.array(codeElementSchema),
    })
    .meta({ title: 'arch-typing component document' });
export type ComponentDocument = z.infer<typeof componentDocumentSchema>;
