# VeryAbstractSyntaxTree
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from arch_typing.facts.raw_facts import CodeReference

_logger = logging.getLogger(__name__)


@dataclass
class CallDependency:
    return_type: Class | Unknown
    references: set[CodeReference] = field(default_factory=set)


@dataclass
class AccessDependency:
    return_type: Namespace | Class | Function | Property | Unknown
    references: set[CodeReference] = field(default_factory=set)


@dataclass
class Property:
    name: str
    fullname: str
    reference: CodeReference
    is_static: bool
    is_public: bool
    type_str: str
    types: list[Class | Unknown] = field(default_factory=list)


@dataclass
class Parameter:
    name: str
    reference: CodeReference
    type_str: str
    types: list[Class | Unknown] = field(default_factory=list)


@dataclass
class Function:
    name: str
    fullname: str
    reference: CodeReference
    is_static: bool
    is_async: bool
    is_public: bool
    return_type_str: str
    return_types: list[Class | Unknown] = field(default_factory=list)
    parameters: list[Parameter] = field(default_factory=list)
    call_dependencies: dict[str, CallDependency] = field(default_factory=dict)
    access_dependencies: dict[str, AccessDependency] = field(default_factory=dict)


@dataclass
class Class:
    name: str
    fullname: str
    reference: CodeReference
    is_public: bool
    is_contract: bool
    inherited_types: list[Class | Unknown] = field(default_factory=list)
    unknowns: list[Unknown] = field(default_factory=list)
    classes: list[Class] = field(default_factory=list)
    functions: list[Function] = field(default_factory=list)
    properties: list[Property] = field(default_factory=list)
    call_dependencies: dict[str, CallDependency] = field(default_factory=dict)
    access_dependencies: dict[str, AccessDependency] = field(default_factory=dict)


@dataclass
class Namespace:
    name: str
    fullname: str
    reference: CodeReference
    namespaces: list[Namespace] = field(default_factory=list)
    unknowns: list[Unknown] = field(default_factory=list)
    classes: list[Class] = field(default_factory=list)
    functions: list[Function] = field(default_factory=list)
    properties: list[Property] = field(default_factory=list)
    call_dependencies: dict[str, CallDependency] = field(default_factory=dict)
    access_dependencies: dict[str, AccessDependency] = field(default_factory=dict)


@dataclass
class Unknown:
    name: str
    fullname: str
    namespaces: list[Namespace] = field(default_factory=list)
    unknowns: list[Unknown] = field(default_factory=list)
    classes: list[Class] = field(default_factory=list)
    functions: list[Function] = field(default_factory=list)
    properties: list[Property] = field(default_factory=list)
    call_dependencies: dict[str, CallDependency] = field(default_factory=dict)
    access_dependencies: dict[str, AccessDependency] = field(default_factory=dict)


type Vast = dict[str, Namespace]
