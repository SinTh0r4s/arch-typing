# arch-typing-engine

arch-typing derives a software architecture from the code itself, using type information and a deterministic algorithm. This repository is for the inference engine: it reads the facts a language-specific extractor exports and derives components and their interfaces from them.

## Documentation

- [Project summary](docs/project-summary.md): the problem, the vision, the approach and the prototype scope.
- [Inference engine](docs/inference-engine.md): the concepts and the algorithm that turns facts and contracts into components.
- [Fact format](docs/fact-format.md): the interface specification for the JSON that extractors write and the engine reads.

## Status

Design phase. There is no implementation yet.
