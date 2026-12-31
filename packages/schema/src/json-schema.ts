import { z } from 'zod';
import { componentDocumentSchema } from './component-document.js';
import { factFileSchema } from './facts.js';

/** JSON Schemas by file name, for tools that are not written in TypeScript. */
export function createJsonSchemas(): Record<string, unknown> {
    return {
        'fact-file.schema.json': z.toJSONSchema(factFileSchema),
        'component-document.schema.json': z.toJSONSchema(componentDocumentSchema),
    };
}
