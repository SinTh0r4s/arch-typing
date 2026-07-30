# ruff: noqa: N815
from __future__ import annotations

from typing import TYPE_CHECKING, Literal

from pydantic import TypeAdapter
from pydantic.dataclasses import dataclass

if TYPE_CHECKING:
    from pathlib import Path


@dataclass(frozen=True)
class CodeReference:
    file: str
    startLine: int
    endLine: int | None
    startColumn: int
    endColumn: int | None


@dataclass
class PropertyFact:
    type: Literal["property"]
    name: str
    fullname: str
    typeStr: str
    types: list[str]
    reference: CodeReference
    isStatic: bool
    isPublic: bool

    @property
    def referenced_types(self) -> set[str]:
        return set(self.types)


@dataclass
class ParameterFact:
    name: str
    typeStr: str
    types: list[str]


@dataclass
class FunctionFact:
    type: Literal["function"]
    name: str
    fullname: str
    parameters: list[ParameterFact]
    returnTypeStr: str
    returnTypes: list[str]
    reference: CodeReference
    isStatic: bool
    isAsync: bool
    isPublic: bool

    @property
    def referenced_types(self) -> set[str]:
        types = set(self.returnTypes)
        for parameter in self.parameters:
            types.update(parameter.types)
        return types


@dataclass
class ClassFact:
    type: Literal["class"]
    name: str
    fullname: str
    inheritedTypes: list[str]
    reference: CodeReference
    isPublic: bool
    isContract: bool

    @property
    def referenced_types(self) -> set[str]:
        return set(self.inheritedTypes)


@dataclass
class NamespaceFact:
    type: Literal["namespace"]
    fullname: str
    reference: CodeReference
    isPublic: bool

    @property
    def referenced_types(self) -> set[str]:
        return set()


@dataclass
class AccessDependencyFact:
    type: Literal["access_dependency"]
    fullname: str
    typeStr: str
    types: list[str]
    reference: CodeReference

    @property
    def referenced_types(self) -> set[str]:
        return set(self.types)


@dataclass
class CallDependencyFact:
    type: Literal["call_dependency"]
    fullname: str
    returnTypeStr: str
    returnTypes: list[str]
    reference: CodeReference

    @property
    def referenced_types(self) -> set[str]:
        return set(self.returnTypes)


type Fact = PropertyFact | FunctionFact | ClassFact | NamespaceFact | AccessDependencyFact | CallDependencyFact


_adapter = TypeAdapter(list[Fact])


def load(path: Path) -> list[Fact]:
    with path.open("r", encoding="utf-8") as file:
        return _adapter.validate_json(file.read())
