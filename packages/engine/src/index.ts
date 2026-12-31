import type { ComponentDocument, FactFile } from '@arch-typing/schema';
import { buildDocument } from './document.js';
import { infer } from './infer.js';
import { buildModel } from './model.js';
import { checkScopes, DEFAULT_SCOPES, type Scopes } from './scopes.js';

export { DEFAULT_SCOPES, type Scopes } from './scopes.js';

export interface InferenceOptions {
    /** Scope names and the integers that order them. Replaces the defaults. */
    scopes?: Scopes;
}

/** Derives the components from facts. The same facts always give the same document, in any order. */
export function inferComponents(facts: FactFile, { scopes = DEFAULT_SCOPES }: InferenceOptions = {}): ComponentDocument {
    const model = buildModel(facts);
    checkScopes(model, scopes);
    return buildDocument(model, infer(model), scopes, facts.revision);
}
