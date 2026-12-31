# Fact format

The fact format is the JSON that every language’s extractor writes and the inference engine reads. It is a flat list of individual facts: what is declared, what extends what, and what uses what.

- **Easy to export.** Any object-oriented language, or one with structs, should be able to produce these facts without much effort. Each fact describes one thing in the code.
- **Language specifics stay in the extractor.** It translates language features into these general facts.
- **The engine builds its own model.** Its first step turns the facts into a representation that inference can work on efficiently. The format is not optimized for that.

## File

```ts
interface FactFile {
    formatVersion: '0.1';
    language: string;
    revision?: string;     // git commit the code references belong to
    facts: Fact[];
}
```

File paths are relative to the project root, so output from two machines can be compared.

## Declarations

```ts
interface Declaration {
    id: string;
    owner?: string;        // id of the enclosing declaration, absent at the top
    name: string;
    isPublic: boolean;
    externalPackage?: string;    // only on standard library and third-party code
    reference?: CodeReference;
}

interface NamespaceFact extends Declaration {
    type: 'namespace';
}

interface ClassFact extends Declaration {
    type: 'class';
    contract?: Contract;
    aliasOf?: string[];    // only on type aliases
}

interface FunctionFact extends Declaration {
    type: 'function';
    parameters: { name: string; types: string[]; typeStr: string }[];
    returnTypes: string[];
    returnTypeStr: string;
    isConstructor: boolean;
    isStatic?: boolean;    // metadata, not used by the engine
    isAsync?: boolean;     // metadata, not used by the engine
}

interface PropertyFact extends Declaration {
    type: 'property';
    types: string[];
    typeStr: string;
    isStatic?: boolean;    // metadata, not used by the engine
}
```

- **id** is the fully qualified name, extended by the signature where overloads share a name. It is unique, and readable enough to be written in an architectural stub. The engine compares ids but never takes them apart; structure comes from `owner`.
- **class** covers every type declaration: classes, structs, interfaces, protocols, traits, enums and aliases.
- **isPublic** means the declaration is part of the public signature. Each extractor maps its language’s visibility levels, such as protected or package-private, onto it.
- **externalPackage** names the package of standard library and third-party code, where closures and components end. The engine groups external declarations by it. The standard library is always named `stdlib`, so the visualizer can hide it. An external declaration is included when the code refers to it.

### Types

A `types` list holds the ids of all types involved, flat: every member of a union, the container and its type arguments, and the bounds of generics. `typeStr` is the type as written in the language and is only for display.

Two ids are reserved and need no declaration:

| Id | Meaning | Examples |
| --- | --- | --- |
| `unknown` | The type is not known | `Any` in Python, `any` and `unknown` in TypeScript |
| `none` | No value | `None` in Python, `null` and `void` elsewhere |

### Constructors

A constructor is a function with `isConstructor` set, owned by the class it creates. Where a language has implicit constructors or struct literals, the extractor emits a constructor fact and a call to it.

### Aliases

A type alias is a class fact whose `aliasOf` lists the types it stands for.

- The engine keeps an alias as its own type and does not resolve it. The closure search stops at the alias and does not follow `aliasOf`, which only records what the alias stands for.
- Supertype facts and constructor calls point to the real class, never to the alias.
- A widely used alias can be promoted to a closure with no implementation behind it. That noise is accepted for now.

### Contracts

```ts
interface Contract {
    kind?: 'service' | 'data' | 'ambient';    // absent: the engine infers service or data
    scope: string;                            // for example 'team'
    internal?: boolean;                       // absent: not stated in the code
}
```

Only class facts can carry a contract. Functions cannot.

## Supertypes

```ts
interface SupertypeFact {
    type: 'supertype';
    subtype: string;
    supertype: string;
    reference?: CodeReference;
}
```

There is one fact for each class a type extends and each interface it implements. It is separate from the class fact because some languages declare it elsewhere, such as `impl Trait for Type` in Rust. Type arguments are not supertypes: `B extends Base<User>` yields `Base` only.

## Usages

```ts
interface CallDependencyFact {
    type: 'call_dependency';
    source: string;
    target: string;
    reference: CodeReference;
}

interface AccessDependencyFact {
    type: 'access_dependency';
    source: string;
    target: string;
    reference: CodeReference;
}
```

- **source** is the declaration whose body contains the usage: the function, or the class or namespace for code outside any function.
- **target** is the declaration being called or accessed.
- Usages carry no type information. The engine takes it from the target’s declaration.

For example, `self.repo.save()` inside `OrderService.place` yields this call:

```json
{
    "type": "call_dependency",
    "source": "shop.OrderService.place",
    "target": "shop.Repo.save",
    "reference": { "file": "shop/orders.py", "startLine": 3, "startColumn": 9, "endLine": 3, "endColumn": 25 }
}
```

To walk up the call tree, the engine finds all calls with a given `target` and repeats the search with each `source`.

## Code references

```ts
interface CodeReference {
    file: string;
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
}
```

Lines and columns count from 1. References let people jump to the code; the engine does not use them for inference.

## Outside the prototype

The core concept is proven first without language-specific features. Types that match an interface only by their shape (duck typing) are left out. An extractor can add them later as supertype facts, with no change to the format.
