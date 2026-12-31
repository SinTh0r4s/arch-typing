import type { ComponentDocument, FactFile } from '@arch-typing/schema';

/** Derives the component document from facts. See docs/inference-engine.md for the algorithm. */
export function inferComponents(_facts: FactFile): ComponentDocument {
    throw new Error('The inference algorithm is not implemented yet.');
}
