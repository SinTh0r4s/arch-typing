import { z } from 'zod';
import {
    codeReferenceSchema,
    contractKindSchema,
    declarationIdSchema,
    parameterSchema,
    revisionSchema,
    typeIdsSchema,
} from './common.js';

export const FACT_FORMAT_VERSION = '0.1';

export const contractSchema = z
    .strictObject({
        /** Absent: the engine infers service or data. */
        kind: contractKindSchema.optional(),
        scope: z.string().min(1),
        /** Absent: not stated in the code. */
        internal: z.boolean().optional(),
    })
    .meta({ id: 'Contract' });
export type Contract = z.infer<typeof contractSchema>;

const declarationFields = {
    id: declarationIdSchema,
    /** Id of the enclosing declaration, absent at the top. */
    owner: declarationIdSchema.optional(),
    name: z.string(),
    /** Whether the declaration is part of the public signature. */
    isPublic: z.boolean(),
    /** Package name, only on standard library and third-party declarations. */
    externalPackage: z.string().min(1).optional(),
    reference: codeReferenceSchema.optional(),
};

export const namespaceFactSchema = z
    .strictObject({ type: z.literal('namespace'), ...declarationFields })
    .meta({ id: 'NamespaceFact' });
export type NamespaceFact = z.infer<typeof namespaceFactSchema>;

/** Any type declaration: class, struct, interface, protocol, trait, enum or alias. */
export const classFactSchema = z
    .strictObject({
        type: z.literal('class'),
        ...declarationFields,
        contract: contractSchema.optional(),
        /** Only on type aliases: the types it stands for. The engine does not follow it. */
        aliasOf: typeIdsSchema.optional(),
    })
    .meta({ id: 'ClassFact' });
export type ClassFact = z.infer<typeof classFactSchema>;

export const functionFactSchema = z
    .strictObject({
        type: z.literal('function'),
        ...declarationFields,
        parameters: z.array(parameterSchema),
        returnTypes: typeIdsSchema,
        returnTypeStr: z.string(),
        isConstructor: z.boolean(),
        /** Metadata, not used by the engine. */
        isStatic: z.boolean().optional(),
        /** Metadata, not used by the engine. */
        isAsync: z.boolean().optional(),
    })
    .meta({ id: 'FunctionFact' });
export type FunctionFact = z.infer<typeof functionFactSchema>;

export const propertyFactSchema = z
    .strictObject({
        type: z.literal('property'),
        ...declarationFields,
        types: typeIdsSchema,
        typeStr: z.string(),
        /** Metadata, not used by the engine. */
        isStatic: z.boolean().optional(),
    })
    .meta({ id: 'PropertyFact' });
export type PropertyFact = z.infer<typeof propertyFactSchema>;

/** One type extends or implements another. */
export const supertypeFactSchema = z
    .strictObject({
        type: z.literal('supertype'),
        subtype: declarationIdSchema,
        supertype: declarationIdSchema,
        reference: codeReferenceSchema.optional(),
    })
    .meta({ id: 'SupertypeFact' });
export type SupertypeFact = z.infer<typeof supertypeFactSchema>;

const usageFields = {
    /** The declaration whose body contains the usage. */
    source: declarationIdSchema,
    /** The declaration being used. */
    target: declarationIdSchema,
    reference: codeReferenceSchema,
};

export const callDependencyFactSchema = z
    .strictObject({ type: z.literal('call_dependency'), ...usageFields })
    .meta({ id: 'CallDependencyFact' });
export type CallDependencyFact = z.infer<typeof callDependencyFactSchema>;

export const accessDependencyFactSchema = z
    .strictObject({ type: z.literal('access_dependency'), ...usageFields })
    .meta({ id: 'AccessDependencyFact' });
export type AccessDependencyFact = z.infer<typeof accessDependencyFactSchema>;

export const factSchema = z
    .discriminatedUnion('type', [
        namespaceFactSchema,
        classFactSchema,
        functionFactSchema,
        propertyFactSchema,
        supertypeFactSchema,
        callDependencyFactSchema,
        accessDependencyFactSchema,
    ])
    .meta({ id: 'Fact' });
export type Fact = z.infer<typeof factSchema>;

export const factFileSchema = z
    .strictObject({
        formatVersion: z.literal(FACT_FORMAT_VERSION),
        language: z.string().min(1),
        revision: revisionSchema.optional(),
        facts: z.array(factSchema),
    })
    .meta({ title: 'arch-typing fact file' });
export type FactFile = z.infer<typeof factFileSchema>;
