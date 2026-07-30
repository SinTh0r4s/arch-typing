from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from arch_typing import contract


@dataclass(frozen=True)
class CodeReference:
    file: Path
    start_line: int
    end_line: int | None
    start_column: int
    end_column: int | None


@dataclass(frozen=True)
class PropertyFact:
    owner: str
    name: str
    type_str: str
    types: frozenset[str]
    reference: CodeReference


@dataclass(frozen=True)
class ParameterFact:
    name: str
    type_str: str
    types: frozenset[str]
    positional: bool
    optional: bool


@dataclass(frozen=True)
class FunctionFact:
    owner: str
    name: str
    fullname: str
    parameters: tuple[ParameterFact, ...]
    type_str: str
    types: frozenset[str]
    reference: CodeReference | Literal["reexported"]
    is_static: bool = False
    is_async: bool = False
    is_generator: bool = False


@dataclass(frozen=True)
class ClassFact:
    owner: str
    name: str
    inherited_types: frozenset[str]
    reference: CodeReference


@dataclass(frozen=True)
class NamespaceFact:
    owner: str | None
    name: str
    reference: CodeReference


@contract
class Builder(ABC):
    @abstractmethod
    def add_fact(self, fact: PropertyFact | FunctionFact | ClassFact | NamespaceFact) -> None: ...
