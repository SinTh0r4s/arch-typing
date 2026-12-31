import { fileURLToPath } from 'node:url';
import { inferComponents } from '@arch-typing/engine';
import { extractFacts } from '@arch-typing/extractor-typescript';
import type { Component } from '@arch-typing/schema';
import { expect, it } from 'vitest';

/** One line for each component, indented below the component that contains it. */
function outline(components: readonly Component[], indent = ''): string[] {
    return components
        .filter(({ external }) => !external)
        .flatMap(({ name, kind, scope, internal, origin, components: inner }) => [
            `${indent}${name}: ${kind} ${scope}${internal ? ' internal' : ''}, ${origin}`,
            ...outline(inner, `${indent}  `),
        ]);
}

const document = inferComponents(extractFacts(fileURLToPath(new URL('..', import.meta.url))));

// The differences to the intended architecture are explained in the README.
it('finds the intended architecture', () => {
    expect(outline(document.components)).toEqual([
        'Aggregation: service system, contract',
        'Cleaning: service system, contract',
        '  CleaningStep: service team internal, contract',
        '  ConvertUnits: service team internal, variant',
        '  DropImplausible: service team internal, variant',
        '  RemoveDuplicates: service team internal, variant',
        'Logger: ambient system, contract',
        'Ingestion: service system, contract',
        '  CsvSource: service team internal, variant',
        '  JsonLinesSource: service team internal, variant',
        '  ReadingParser: service team internal, promoted',
        '  Source: service team internal, contract',
        '  SourceContent: data team internal, promoted', // Not intended
        'DailySummary: data system, contract',
        'PipelineConfig: data system, contract',
        'Reading: data system, contract',
        'Rejection: data team internal, promoted', // Intended as system
        'RunReport: data system, contract',
        'Pipeline: service system, contract',
        'Publishing: service system, contract',
        '  JsonSink: service team internal, variant',
        '  MarkdownSink: service team internal, variant',
        '  Sink: service team internal, contract',
    ]);
});

it('keeps the running statistics hidden inside the aggregation', () => {
    const aggregation = document.components.find(({ name }) => name === 'Aggregation');
    expect(aggregation?.implementation.map(({ id }) => id)).toContain('src/aggregation/running-statistics.RunningStatistics');
});
