from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from pathlib import Path

    from arch_typing.markers import Module


@dataclass
class CodeMapping:
    file: Path
    line: int
    column: int


@dataclass
class Parameter:
    name: str
    types: list[Class | str] = field(default_factory=list)


@dataclass
class Function:
    name: str
    fullname: str
    is_static: bool
    is_async: bool
    code_mapping: CodeMapping | None = None
    parameters: list[Parameter] = field(default_factory=list)
    return_types: list[Class | str] = field(default_factory=list)
    content_references: list[Class | Property | Function | str] = field(default_factory=list)
    parent: Namespace | Class | Function | None = None


# TODO: rework data model to represent overloaded functions


@dataclass
class Property:
    name: str
    fullname: str
    code_mapping: CodeMapping | None = None
    types: list[Class | str] = field(default_factory=list)
    parent: Namespace | Class | Function | None = None


@dataclass
class Class:
    name: str
    fullname: str
    code_mapping: CodeMapping | None = None
    inherited_types: list[Class | str] = field(default_factory=list)
    constructor: Function | None = None
    methods: dict[str, Function] = field(default_factory=dict)
    properties: dict[str, Property] = field(default_factory=dict)
    classes: dict[str, Class] = field(default_factory=dict)
    is_marked_contract: bool = False
    belongs_to_contracts: set[str] = field(default_factory=set)
    module: Module | None = None
    parent: Namespace | Class | None = None


@dataclass
class Namespace:
    name: str
    fullname: str
    code_mapping: CodeMapping | None = None
    classes: dict[str, Class | str] = field(default_factory=dict)
    properties: dict[str, Property | str] = field(default_factory=dict)
    functions: dict[str, Function | str] = field(default_factory=dict)
    content_references: list[Class | Property | Function | str] = field(default_factory=list)
    parent: Namespace | None = None
