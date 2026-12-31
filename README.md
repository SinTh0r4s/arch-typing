# arch-typing-engine

arch-typing derives a software architecture from the code itself, using type information and a deterministic algorithm. This monorepo reads the facts a language-specific extractor exports, derives components and their interfaces from them, and shows the result.

## Packages

| Package | Purpose | Status |
| --- | --- | --- |
| [schema](packages/schema) | Zod schemas for the facts and the component document, with generated [JSON Schemas](packages/schema/json-schema) | Implemented |
| [engine](packages/engine) | Turns facts into a component document | Interface only |
| [visualizer](packages/visualizer) | Web app that shows a component document as a graph | Working prototype |

The engine and the visualizer depend only on the schema package, never on each other.

## Visualizer

Run `pnpm install` once. After that, start the visualizer from the repository root:

```sh
pnpm visualize                  # asks for a file
pnpm visualize result.json      # opens that file
pnpm visualize:sample           # opens the sample web shop
```

It opens in the browser. In VS Code, the same scripts have a play button in the "NPM Scripts" section of the Explorer.

- Drag to pan, scroll to zoom.
- The `+` button on a component shows the components inside it. All others stay as they are.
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
