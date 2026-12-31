# Example: weather data pipeline

A small pipeline that reads measurements of weather stations, cleans them, and publishes a summary for each day.

```sh
pnpm --filter @arch-typing/example-data-pipeline start    # runs the pipeline, results are in out/
pnpm analyze examples/data-pipeline                       # derives its architecture and shows it
```

## Intended architecture

This was drawn before the code was written. `test/architecture.test.ts` compares it with what the analysis finds.

```mermaid
flowchart LR
    Pipeline --> Ingestion
    Pipeline --> Cleaning
    Pipeline --> Aggregation
    Pipeline --> Publishing

    subgraph Ingestion
        Source
        CsvSource -.-> Source
        JsonLinesSource -.-> Source
        CsvSource --> ReadingParser
        JsonLinesSource --> ReadingParser
    end
    subgraph Cleaning
        CleaningStep
        DropImplausible -.-> CleaningStep
        RemoveDuplicates -.-> CleaningStep
        ConvertUnits -.-> CleaningStep
    end
    subgraph Aggregation
        RunningStatistics
    end
    subgraph Publishing
        Sink
        JsonSink -.-> Sink
        MarkdownSink -.-> Sink
    end
```

| Component | Kind | Scope | Declared | Responsibility |
| --- | --- | --- | --- | --- |
| Pipeline | service | system | yes | Runs the four stages in order and reports the result |
| Ingestion | service | system | yes | Reads all configured files |
| Source | service | team | yes, internal | One file format. Variants: CsvSource and JsonLinesSource |
| ReadingParser | service | team | no | Checks raw fields. Both sources need it, so it should be promoted as a shared implementation |
| Cleaning | service | system | yes | Applies all cleaning steps |
| CleaningStep | service | team | yes, internal | One rule. Variants: DropImplausible, RemoveDuplicates and ConvertUnits |
| Aggregation | service | system | yes | Summarizes the readings of a station for each day |
| RunningStatistics | service | none | no | A detail that should stay hidden inside Aggregation |
| Publishing | service | system | yes | Writes the summaries to all configured places |
| Sink | service | team | yes, internal | One output format. Variants: JsonSink and MarkdownSink |
| Logger | ambient | system | yes | Used everywhere |
| Reading, DailySummary, PipelineConfig, RunReport | data | system | yes | What flows between the stages |
| Rejection | data | system | no | Why a reading was dropped. The stages and the report share it, so it should be promoted as a shared signature |

The data flow is `PipelineConfig`, then `Reading` between ingestion, cleaning and aggregation, then `DailySummary` to publishing, and finally a `RunReport`.

## What the analysis finds

All declared components and their variants are where they were intended, `ReadingParser` is promoted inside Ingestion, and `RunningStatistics` stays hidden. Two things are different:

- **Rejection** is `team` and internal, not `system`. A promoted component gets the narrowest scope of the components that use it, and both `Source` and `CleaningStep` are internal to a team. It still ends up at the top level, because components in several stages use it.
- **SourceContent** is an additional component inside Ingestion. It is what a `Source` returns, so the sources and the parser share it. The intended architecture had missed it.
