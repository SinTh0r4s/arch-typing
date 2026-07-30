### Assumptions:

- Large projects require a typed code base to be maintainable -> assumed there is ~full typing
- Decorators do not change the signature of a function and are therefore an implementation detail,
- class methods use self and cls to refer to class & instance. Force names to comply with ruff N804 & N805. Other
  parameters may not use that name. This assumption can be resolved in extraction, but is quite complex

### Builder:

- Something associated with the owner is only then not an implementation detail if the fullname starts with the owner.
  Nevertheless, they are reexported and could be used by other modules
- link the implementation of one overloaded function to all overloaded with the same fullname