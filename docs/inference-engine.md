# Inference engine

The engine derives components from type facts plus contracts, each with a kind and a scope. Its output is a data artifact, a JSON file that describes the inferred architectural abstraction. Its structure is defined in [Component document](component-document.md).

## Concepts

These definitions describe what each concept represents:

- **Contract.** The public signature of an architecturally significant type.
- **Closure.** The set of signatures of types reachable from a contract through public signature elements. A closure ends at the standard library, third-party code or another closure.
- **Component.** The implementation hidden behind a closure. A component ends at the standard library, third-party code or another closure.
- **Scope.** The measure of architectural significance. Closures and components nest fully inside those of the next wider scope.

A type is architecturally significant either because it is declared so by a developer or architect, in code or in a stub, or because the engine infers it. Inferred significance means exactly one thing: a promoted closure.

Third-party packages and the standard library are components too. A closure still ends there, and each package appears as one component on the other side.

## Contract declaration

Not all signatures are created equal. Those that are architecturally significant are classified as either of these contracts. (The distinction matters only for analysers and visualizers.)

| Kind | What it is | Typical form | Role in analysis and visualization |
| --- | --- | --- | --- |
| Service contract | Does something on data and interacts with other services | Classes, interfaces, protocols | The components of a program |
| Data contract | Payload that rides through the software and gets transformed by services | Structs, classes with a few access helpers | What flows between components |
| Ambient contract | Present everywhere and injected almost anywhere: logging, session handling, configuration | Usually services or config objects | Hidden in the visualization by default; where logging is piped and called rarely matters |

Each kind has its own optional decorator. A plain **contract** decorator leaves the kind to the engine:

- A class that exposes any properties is a data contract.
- A class that exposes nothing but functions is a service contract.

Ambient contracts are never inferred: they must be labelled explicitly, or they are treated as a service or data contract like any other.

### Contract scope

Each contract annotation carries a scope: how far up the organization the contract matters. Scopes are names, each backed by an integer that orders them, like log levels.

| Scope (default) | Value (example) |
| --- | --- |
| system | 30 |
| team | 20 |
| developer | 10 |

- **Defaults follow the organization.** Software tends to mirror organizational structure, so developer, team and system give most projects a good starting point.
- **Room for customization.** A project can add its own custom labels and scopes between the defaults later without renumbering, for example a department scope at 25.

### Internal contracts

A contract can also be declared internal. An internal contract may only be used by components of its own scope that lie within the same parent component at the next higher scope; it shapes the design inside that parent but stays hidden from everything outside it. This limits the complexity a scope exposes without limiting how it is built inside, for example a team-internal strategy pattern behind a team contract. Whether contracts default to internal or not is still open.

## Architectural stubs

Architectural stubs are an optional supplement outside the code base: the same contract information as in-code annotations, kept in a separate file. They exist for code you do not want to touch, for example for compliance reasons, or for retrofitting an existing project, much like Python type stubs.

- **Contracts.** A stub names an interface by its identifier and gives it a kind (contract, service, data or ambient) and a scope, exactly like a decorator would.
- **Dependencies types cannot see.** A stub can also declare links that static types do not capture, such as file IO, network IO or plain string references as artificial types: the stubs add a type and the usage to the IO calls.
- **Entirely optional.** The author chooses what to include and at which scope. Writing stubs is manual work, comparable to maintaining ArchUnit rules or C4 diagrams.
- **Conflicts with code.** A stub and an in-code annotation can only collide by giving one interface different scopes. The higher scope wins: if the architect declares a system-scope contract and the developer marks it as developer scope, it is a system-scope contract.

Any other wrong or overlapping input produces a messy diagram with unnecessary components. That invites a second look and draws attention in the pull request, where it gets revised.

## Closure building

Inference runs in two phases. First, all closures are built from signatures alone. Only then is the actual code (functions, classes and their bodies) assigned to closures. This then forms components. This section tackles the creation of closures.

1. **Variant contracts.** Start from all contracts declared in code or stubs. Every type that implements, extends or inherits a declared contract's type is added as a variant contract. A variant takes its contract's scope and internal flag; with several parent contracts, the highest scope wins, and the variant is public if any parent is public. There are no special cases: an abstract contract with a single implementation still yields two closures, the contract and its variant, while a contract marker placed on an implementation yields one contract that contains it. The name is variant rather than implementation because a contract can itself carry a full implementation.
2. **Reachability.** From the root of each contract, a breadth-first search visits every type reachable through public signature elements. Each visited type records which closures reached it. The search stops at the root of another contract. For generics, the bounds count; for unions, every member type; type aliases are kept as they are, not resolved. Base classes are not reached this way.
3. **Contract graph.** A simplified graph is built with one node per contract and a link from A to B wherever A's closure reached B's root. Then a transitive reduction is performed.

   Cycles are handled in three moves: every cycle is first collapsed into a single node, the transitive reduction runs on the resulting cycle-free graph, and the cycle collapse is then undone. Links inside a cycle are kept as they are. This keeps the result deterministic, at the cost of more and smaller components on higher levels wherever the code has cycles; that is less clear as a design, but it is the truth of the code.

   Reachability is then cleaned up wherever a link was trimmed, to avoid unnecessary promotions: if the link from A to C was removed because A reaches C through B, any type reached by both A and C no longer counts as reached by A.
4. **Assignment.** Every type is then checked against the closures that reached it:
   - Reached by none: ignored in this phase.
   - Reached by exactly one: assigned to that closure.
   - Reached by several: promoted to a new closure of its own. A promoted closure is internal if at least one closure using it is internal, and it takes the lowest scope of all closures using it. Each promoted closure is added to the contract graph and step 3 runs again, until no type is reached by several closures.
5. **Implementation assignment.** Implementations not yet assigned to a closure are traced backwards from their constructors: a graph search walks up the call tree through all callers, then their callers, and so on, until it hits code that belongs to a closure, meaning the functions of a closure’s root type and the implementations of types assigned to that closure. Every closure the search hits is recorded. Where constructors lead nowhere, the type counts as hit by every closure that its own implementations hit.
6. **Classification.** Every implementation is then checked against the closures it hit, as in step 4:
   - Hit none: unreachable code, promoted to a closure of its own. These closures stay unconnected, shown as separate graphs in the same diagram. Each one is either dead code or has an implicit entry point at its root, which developers can then make explicit. For libraries, the separate pieces are simply shown side by side.
   - Hit exactly one: assigned to that closure. This is the clean, desired case.
   - Hit several: promoted to a closure of its own, which is always internal. Its scope follows the same rule as in step 4: the lowest scope of all closures using it.

   Every promotion sends the algorithm back to step 3, and the steps repeat until nothing is promoted any more. Speed is not a concern yet; the goal for now is a working algorithm.

Inference never fails and never judges. It always produces a result, even where an internal closure ends up used from outside its parent; finding such violations is the job of a linter running over the result later.

## Choices in the prototype

The steps above leave some details open. The prototype settles them like this:

- **Absorbed promotions.** If a type promoted in step 4 is only used by another promoted closure, it becomes part of that closure. A cycle of shared types becomes one promoted closure, named after its first type in alphabetical order.
- **Order in step 6.** If a type is used through another one that also needs a promotion, the other one is promoted first. For unreached code, only its root becomes a closure.
- **Where constructors lead nowhere.** The search then uses the callers of the type's other functions, the types that implement or extend it, and the type it is declared in. A type with none of these counts as unreached, for example an enum that only private code mentions.
- **Unreached closures** take the widest scope and are public.
- **Kinds.** Inherited properties count as exposed, and an alias is data. A variant does not take over the kind of its contract, so a variant of an ambient contract is a service or data.
- **Internal.** A contract that says nothing about it is not internal.
- **Scopes without a value** are an input error, because the engine cannot order them.

Architectural stubs are not read yet.
