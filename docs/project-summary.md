# arch-typing: project summary

Dec 11, 2026 · SinTh0r4s · Draft for discussion

## Problem

Architecture erodes because the picture architects steer by is not the system that exists. An architectural diagram is usually outdated as soon as it is finished.

- **Architects decide on a wishful state.** Especially at the system level, where they no longer interact with the code, they must make decisions about how the system should look rather than how it is.
- **The expensive bugs are architectural.** Writing a function is easy, especially in the age of AI, and a bug in a function is easy to find and fix with a unit test. The costly bugs are architectural misunderstandings between many people with different personalities, habits and interpretations.
- **Architects' attention is scarce and difficult to invest.** Without reliable information they either over-control or lose the coherent macro-level vision. arch-typing steers their attention to the boundaries that matter and improves the information base they steer by.

## Vision and core assumptions

arch-typing derives architectural abstractions from the implementation itself, so architects see the truth of the code instead of a drawing of intent. That lets them exercise detailed control where it matters and delegate everything else with confidence.

The idea borrows from type-driven development, mostly used in functional languages, and applies it to existing imperative languages at scale. It extracts higher-level structures first, and traces them into more usable detail the better a language's type system is and the more its types are used.

1. **Writing a function is easy; scaling into a working system is hard.** The difficulty is coherence across many contributors, not local correctness.
2. **Not every interface is created equal.** A function signature, a struct, a class and an abstract interface are all interfaces, and each can play any role. What matters is the developer's intention: a utility that cuts a large function into manageable pieces, or a major entry into a component.
3. **Compiler type guarantees plus deterministic algorithms give trustworthy output.** The same code always yields the same architecture, so results can be diffed and enforced.
4. **Freedom inside, control at the boundaries.** Any developer can implement whatever a feature needs, while significant boundaries stay pulled into a coherent macro-level vision (up to the human skill level of the architect).

## Components and interfaces

A component is a grouping in the code itself, nested to any depth. It usually starts as a class or a function; functions and classes are grouped into a small component, and components into larger ones.

- **Depth follows the type system.** The tool goes as deep as the language's types allow, but the focus is class level and upward.
- **An interface is a boundary of a grouping, at any level.** That level can be a developer's, a team's, a unit architect's, a system architect's or anything in between. How many levels or perspectives exist depends on the software and how its owners want to cluster it.
- **Code, not files.** The tool ignores file names and file imports and looks only at what links with what in the code. A large file may hold many unrelated things, and a class elsewhere may use only one interface from it. This also keeps results stable when files are renamed or moved.

## Approach

A pipeline of three standardized layers keeps languages apart from the architecture logic: per-language fact extractors, one inference engine, and consumers of its output.

```mermaid
flowchart TD
    ts["TypeScript fact extractor<br/>next step: TS compiler API"]:::later
    py["Python fact extractor<br/>basedpyright fork"]
    facts(["Facts interface (standardized JSON)<br/>types declared and used, boundary annotations"])
    engine["Architectural inference engine<br/>deterministic, language-agnostic"]
    doc(["Component document interface<br/>standardized JSON + runtime schema (zod)"])
    analysis["Analysis<br/>future: flag boundary changes"]:::later
    viz["Visualization<br/>drill-down, architecture derived from code"]
    ts -.-> facts
    py --> facts
    facts --> engine
    engine --> doc
    doc -.-> analysis
    doc --> viz
    classDef later stroke-dasharray: 5 4
```

*Dashed parts come after the prototype. Rounded boxes are standardized interfaces.*

1. **Fact extractors, one per language.** Each is basically a type inference engine that extracts which type is declared and used where, plus boundary annotations. Output is a standardized JSON fact format. Weakly typed code yields what can be inferred; the rest is marked unknown.
2. **Architectural inference engine.** Every language is consumed by the same engine, which uses deterministic algorithms to derive components and their interfaces from the facts.

**Without annotations** the tool still runs. It treats all interfaces as equal, so the result is a type graph, and will probably look like a mess. Annotations are what turn that graph into an architecture, and few are needed: about 10 annotations in the right spots already partition a whole system into a high-level diagram that shows what actually communicates with what.

**What it reads and what it misses.** The prototype sees only code. Anything that leaves the code base through IO (file or networking) is not captured, unless it is declared in architectural stubs. Within the code, the result reflects static type coupling: links through strings and IDs or dynamic code are invisible or only partly visible. Cyclic dependencies between types are a further limit: the tool can only abstract reliably up to the level where the largest cycles live, because everything inside a cycle stays at the same level. Cycles spanning large parts of a code base are fundamentally unsound designs and rare in practice.

Free functions that connect to no contracted code, such as a library of standalone utilities, are ignored as architecturally insignificant. The cost: a small free function that acts as an entry point, for example a CLI command that triggers a lot of work, does not show up.

**Where it runs.** CLI and CI, fast enough to be close to real time.

## Boundary annotations

Developers and architects mark intended component boundaries explicitly, because types alone cannot tell a helper from a component entry point.

- **Decorators** where the language supports them, structured comments elsewhere.
- **Who annotates:** a developer to declare their intent and/or an architect reconstructing the design of an existing code base.
- **Architectural stubs.** The engine also consumes an optional file outside the code that lists interface identifiers and their significance, as an alternative to marking interfaces in code. This lets existing projects be retrofitted without touching their code, much like Python type stubs. It can go further and declare dependencies that static types cannot capture: like file IO, network IO or dynamic references. This gives whoever maintains the system a handle on those links. Capturing them is manual and slow, the same kind of investment ArchUnit or C4 diagrams need, but every entry is optional: the author chooses what to include and at which level.

## How it differs from existing tools

arch-typing builds a tool chain with guarantees from the code base to the architectural abstraction. Humans still choose the significant interfaces, but the ground truth of the types is always fully considered, which severely limits how much wrong input can derail the result. A wrongly chosen interface shows up as a messy or odd diagram that invites a second look.

| Approach | How the abstraction is made | Weakness arch-typing addresses |
| --- | --- | --- |
| ArchUnit and similar | Humans define components manually, then write lint rules on them | Fine control, but the human definition can be suboptimal or simply wrong and cost a lot of time |
| C4 generators and diagramming | Humans interpret the software into an abstraction | Depends on human interpretation and goes stale |
| Clustering on type or dependency graphs | Statistical: guess what belongs together from linkages | Not deterministic and blind to intent |
| arch-typing | Deterministic: declared boundaries plus type facts | Abstraction is derived, not drawn |

**Trust in the output** comes from two things: the inference algorithm will be publicly described, so anyone can check how it applied to their case, and the visualization lets users drill down to see what links where, which explains why things are grouped together.

## Who it is for

Architects are the primary user group; it is a top-down tool. It gives them guarantees about the information they use daily that they could never get before.

- **Architects** organize their work around the real structure and step in only where boundaries change. Noise in form of other code changes are automatically filtered out.
- **Tech leads and developers** know where they are free to implement as they see fit, and where they must take boundaries, other teams and the larger vision into account.
- **Junior developers and coding agents** get explicit guidance on where care is needed and more experienced members have a trigger point to add further guidance.

## Prototype scope

The goal right now is a working prototype of the pipeline end to end; everything in Ideas waits.

| Part | Prototype choice | Notes |
| --- | --- | --- |
| Python fact extractor | Existing basedpyright fork | Already modified to serve as a makeshift fact extractor. |
| Fact format | Standardized JSON | The interface every extractor writes to. |
| Inference engine | Deterministic, language-agnostic | Emits the component document. |
| Component document | JSON plus a runtime schema | The interface every post-processing step reads. Probably zod. |
| Post-processing | Visualization with drill-down | The only consumer in the prototype; analysis comes later. |
| TypeScript fact extractor | Next step, not in the prototype | TypeScript 7.0 has no JavaScript API, so exclude 7.0.\*. TypeScript 7.1 (in beta and RC as of Dec 2026) adds a new preview API (typescript/sync, typescript/async); otherwise use the 6.x compiler API. |

## Ideas for later

Features to build on the component document once the prototype works.

- **PR check with targeted approvals.** Run the tool as a mandatory check, compare the result to the previous version, and require approval from the responsible architect when critical interfaces change. Only a change to a boundary's type description counts, not a new use of it; its weight follows the interface's significance.
- **Targeted notifications** when a PR touches a significant boundary.
- **Architectural linting.** Rules over the component document, such as forbidden dependencies between components.
- **Assigning responsibilities.** Owners per component or boundary, which also drives who approves.
- **Refactoring targets.** Point at places where the derived structure and the intended one diverge, and at components that hold an unusual amount of code.
- **More languages** through additional fact extractors.
- **Component stubs for dependencies.** Stubs at the level of the component document, describing the components of an external dependency. They let analysis and visualization place libraries and pre-compiled binaries without source into the structure and show what is used where. Inspired by Python type stubs, a library's component stub can ship with the package or live in an artifact store, be downloaded automatically, and merge into the consumer's own graph; for anything else it can be written by hand.
- **Fact extractors beyond code.** Extractors for RPC specifications and file or configuration formats could link a producer of a data type to its consumer across network and file boundaries.
- **Target architecture.** A second diagram describing where the system should go, compared against the derived one.
- **IDE integration.** Add real-time previews to changes. Maybe this could go as far as providing an alternate navigation menu to IDEs.
