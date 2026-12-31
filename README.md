# arch-typing-engine

> [!IMPORTANT]
> Entirely vibe-coded to experiment with the envisioned algorithm

arch-typing derives a software architecture from the code itself, using type information and a deterministic algorithm. This monorepo reads the facts of a TypeScript project, derives components and their interfaces from them, and shows the result. Extractors for other languages can write the same facts.

## Packages

| Package | Purpose | Status |
| --- | --- | --- |
| [schema](packages/schema) | Zod schemas for the facts and the component document, with generated [JSON Schemas](packages/schema/json-schema) | Implemented |
| [decorators](packages/decorators) | Decorators that mark contracts in TypeScript code | Working prototype |
| [extractor-typescript](packages/extractor-typescript) | Reads the facts of a TypeScript project with the compiler API | Working prototype |
| [engine](packages/engine) | Turns facts into a component document | Working prototype |
| [visualizer](packages/visualizer) | Web app that shows a component document as a graph | Working prototype |

The extractor, the engine and the visualizer depend only on the schema package, never on each other.

## Try it

```sh
pnpm install
pnpm analyze examples/data-pipeline
```

This runs the whole chain on the [example pipeline](examples/data-pipeline) and opens the result in the browser. It works with any folder that has a `tsconfig.json`. The facts and the component document are written to `.arch-typing/` in that folder. Options are `--scope name=value` and `--no-open`.

Components start from contracts, so mark some types first. [How to do that](packages/extractor-typescript#contracts).

## TypeScript extractor

```sh
pnpm extract examples/data-pipeline facts.json    # a folder with a tsconfig.json, or the file itself
```

## Engine

```sh
pnpm infer facts.json result.json                          # facts in, component document out
pnpm infer facts.json result.json --scope department=25    # adds a scope to developer, team and system
pnpm infer:sample                                          # writes webshop-result.json from sample facts
```

Then open the result with `pnpm visualize result.json`. The sample facts describe the same invented web shop as the visualizer's sample. `node packages/engine/scripts/generate-sample.mjs` writes them again.

## Visualizer

Run `pnpm install` once. After that, start the visualizer from the repository root:

```sh
pnpm visualize                  # asks for a file
pnpm visualize result.json      # opens that file
pnpm visualize:sample           # opens the sample web shop
```

It opens in the browser. In VS Code, the same scripts have a play button in the "NPM Scripts" section of the Explorer.

- Drag to pan, scroll to zoom.
- The `+` button on a component shows the components inside it. Everything around it stays as it is and only makes room.
- An arrow into or out of an opened component ends at a dot on its edge. Inside, everything that belongs to that arrow connects to the dot. Click a dot to see the whole arrow.
- Click a component or an arrow to see its signatures and uses, with file and line.
- Solid arrows are uses, dashed arrows are inheritance only. The number is how many uses an arrow stands for.
- Ambient components and the standard library are hidden at first. Switch them on at the top.

The sample is an invented web shop. `pnpm --filter @arch-typing/visualizer generate-sample` writes it again.

## Documentation

- [Project summary](docs/project-summary.md): the problem, the vision, the approach and the prototype scope.
- [Fact format](docs/fact-format.md): the JSON that extractors write and the engine reads.
- [Inference engine](docs/inference-engine.md): the concepts and the algorithm that turns facts and contracts into components.
- [Component document](docs/component-document.md): the JSON that the engine writes and the visualizer reads.

## Development

Requires Node.js 22 or newer and pnpm.

```sh
pnpm install
pnpm build       # builds all packages and regenerates the JSON Schemas
pnpm typecheck
pnpm test
```

Extractors in other languages can validate their output against `packages/schema/json-schema/fact-file.schema.json`. In TypeScript, use the schemas directly, on parsed JSON or on objects passed at runtime:

```ts
import { factFileSchema } from '@arch-typing/schema';

const facts = factFileSchema.parse(data);
```
