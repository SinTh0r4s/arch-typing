# TypeScript extractor

Reads a TypeScript project with the compiler API of TypeScript 7.1 and writes its [facts](../../docs/fact-format.md).

## Contracts

Classes are marked with a decorator:

```ts
import { service } from '@arch-typing/decorators';

@service('system')
export class Ingestion {}
```

TypeScript has no decorators on interfaces and type aliases, so they are marked in their comment. This also works on classes, and needs no import:

```ts
/** One file format. @service team internal */
export interface Source {}
```

| Decorator | Comment | Kind |
| --- | --- | --- |
| `@contract('team')` | `@contract team` | Inferred |
| `@service('team')` | `@service team` | Service |
| `@data('team')` | `@data team` | Data |
| `@ambient('team')` | `@ambient team` | Ambient |
| `@service('team', { internal: true })` | `@service team internal` | Internal, works with all of them |

The decorators do nothing when the program runs. Their scope has to be a plain text, because the code is only read.

## How TypeScript becomes facts

- **Ids** are the path of the module without its extension, then all names around the declaration: `src/pipeline.Pipeline.run`. Moving or renaming code changes them. A value with the same name as a type gets `#value`.
- **Classes** are classes, interfaces, enums and type aliases. An alias of an object type, such as `type User = { name: string }`, counts as a class of its own. All other aliases get `aliasOf`.
- **Functions** include properties and variables that hold a function. Overloads are one function that accepts what any of them does.
- **Public** is everything exported from its module, and every member that is not private, protected or `#private`.
- **Constructors** that are not written down are added. Values of class fields count as part of the constructor.
- **Object literals** call a constructor named `{}` of the type that is expected at their place. If TypeScript expects no named type there, nothing is recorded. This happens in `list.map(() => ({ ... }))`, even when the result is returned as a named type.
- **Calls** lead to the declared member. A call through an interface leads to the interface, not to a class behind it.
- **Libraries** appear only as far as the code uses them, and the types in their signatures are not followed.
- **Files** are those that the `tsconfig.json` includes. Other packages of a monorepo are treated as libraries.
