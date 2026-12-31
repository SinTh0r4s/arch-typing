# Component document

The component document is the JSON the inference engine produces and every consumer reads, such as the visualizer. Everything in it is a component, and components are nested inside components.

- **It connects the abstraction to the code.** Types, members, implementations and every single use carry a code reference, so anyone can jump to the place and run `git blame` on it.
- **It explains itself.** Each promotion and each use records its cause, so people can drill down and see why things are grouped or connected.
- **It does not judge.** Violations are not part of it. A linter finds them from `scope`, `internal` and the nesting.

## Document

```ts
interface ComponentDocument {
    formatVersion: '0.1';
    revision?: string;                // git commit the code references belong to
    scopes: Record<string, number>;   // for example { developer: 10, team: 20, system: 30 }
    components: Component[];          // top level, all others are nested inside
    unassigned: CodeElement[];        // code in no component, such as free functions
}
```

Lists are sorted by id, or by code position where entries have none, so the same code always gives the same file. A comparison of two versions should ignore references, because lines move all the time.

## Components

```ts
interface Component {
    id: string;                       // id of the root type, or the package name
    name: string;
    kind?: 'service' | 'data' | 'ambient';    // absent on package components
    scope: string;
    internal: boolean;
    external: boolean;                // standard library or third-party code
    origin: 'contract' | 'variant' | 'promoted' | 'package';
    promotion?: {                     // only when origin is 'promoted'
        reason: 'shared signature' | 'shared implementation' | 'unreached';
        usedBy: string[];             // component ids
    };
    closure: TypeSignature[];
    implementation: CodeElement[];    // the code hidden behind the closure
    components: Component[];          // components inside this one
    uses: Use[];
}

interface CodeElement {
    id: string;
    reference?: CodeReference;        // missing only for external code without source
}
```

### Closure

```ts
interface TypeSignature {
    id: string;
    name: string;
    aliasOf?: string[];
    members: (FunctionSignature | PropertySignature)[];    // public members only
    reference?: CodeReference;
}

interface FunctionSignature {
    type: 'function';
    id: string;
    name: string;
    parameters: { name: string; types: string[]; typeStr: string }[];
    returnTypes: string[];
    returnTypeStr: string;
    isConstructor: boolean;
    reference?: CodeReference;
}

interface PropertySignature {
    type: 'property';
    id: string;
    name: string;
    types: string[];
    typeStr: string;
    reference?: CodeReference;
}
```

The closure holds full signatures, while the implementation is only a list of ids. Two versions can therefore be compared for boundary changes without the fact files.

### Uses

```ts
interface Use {
    target: string;                   // component id
    kind: 'signature' | 'supertype' | 'call' | 'access';
    from: string;                     // declaration ids
    to: string;
    reference: CodeReference;
}
```

There is one entry for each place in the code where a component uses another. Inheritance is a use of kind `supertype`, whether the supertype is in the same code base or in a package. Uses are complete: links trimmed while closures are built still appear here.

### Packages

The standard library and each third-party package are components with `external` set, at the top level. With type information, the closure lists the types that are used. Without it, the component is just the package name.

## Open questions

- **Which component is a shared one nested in?** For now: the narrowest component of a wider scope that contains all its users, or the top level if there is none. A variant that no code creates stays next to its contract. One user elsewhere is enough to move a component out of its parent, even where that use is a violation.
- **Where do free functions that touch contracted code belong?** For now they are unassigned, so a connection running through one does not show up.
