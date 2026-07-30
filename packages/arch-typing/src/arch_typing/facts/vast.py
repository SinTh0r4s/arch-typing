# VeryAbstractSyntaxTree
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Self, overload

from arch_typing.facts.raw_facts import (
    AccessDependencyFact,
    CallDependencyFact,
    ClassFact,
    CodeReference,
    Fact,
    FunctionFact,
    NamespaceFact,
    PropertyFact,
)

if TYPE_CHECKING:
    from arch_typing.facts.config import Config

_logger = logging.getLogger(__name__)


@dataclass
class CallDependency:
    fullname: str
    return_type: str
    return_types: list[str]
    references: set[CodeReference]


@dataclass
class AccessDependency:
    fullname: str
    return_type: str
    return_types: list[str]
    references: set[CodeReference]


@dataclass
class Property:
    name: str
    type_str: str
    types: list[str]
    reference: CodeReference
    is_static: bool
    is_public: bool


@dataclass
class Parameter:
    name: str
    type_str: str
    types: list[Class]


@dataclass
class Function:
    name: str
    parameters: list[Parameter]
    return_type_str: str
    return_types: list[Class]
    reference: CodeReference
    is_static: bool
    is_async: bool
    is_public: bool


@dataclass
class Class:
    name: str
    inherited_types: list[Class]
    child_classes: list[Class]
    methods: list[Function]
    properties: list[Property]
    reference: CodeReference
    is_public: bool
    is_contract: bool


@dataclass
class Namespace:
    name: str
    namespaces: list[Namespace] = field(default_factory=list)
    classes: list[Class] = field(default_factory=list)
    functions: list[Function] = field(default_factory=list)
    properties: list[Property] = field(default_factory=list)
    call_dependencies: dict[str, CallDependency] = field(default_factory=dict)
    access_dependencies: dict[str, AccessDependency] = field(default_factory=dict)


@dataclass
class ShelfByType:
    namespaces: list[NamespaceFact] = field(default_factory=list)
    classes: list[ClassFact] = field(default_factory=list)
    functions: list[FunctionFact] = field(default_factory=list)
    properties: list[PropertyFact] = field(default_factory=list)
    call_dependency_facts: list[CallDependencyFact] = field(default_factory=list)
    access_dependency_facts: list[AccessDependencyFact] = field(default_factory=list)

    def accept(self, facts: list[Fact]) -> Self:
        for fact in facts:
            match fact:
                case NamespaceFact():
                    self.namespaces.append(fact)
                case ClassFact():
                    self.classes.append(fact)
                case FunctionFact():
                    self.functions.append(fact)
                case PropertyFact():
                    self.properties.append(fact)
                case CallDependencyFact():
                    self.call_dependency_facts.append(fact)
                case AccessDependencyFact():
                    self.access_dependency_facts.append(fact)
        _logger.debug("NamespaceFacts: %i", len(self.namespaces))
        _logger.debug("Classes: %i", len(self.classes))
        _logger.debug("Functions: %i", len(self.functions))
        _logger.debug("Properties: %i", len(self.properties))
        _logger.debug("CallDependencies: %i", len(self.call_dependency_facts))
        _logger.debug("AccessDependencies: %i", len(self.access_dependency_facts))
        return self

    def sort(self) -> Self:
        def key(fact: Fact) -> int:
            return fact.fullname.count(".")

        self.namespaces.sort(key=key)
        self.classes.sort(key=key)
        self.functions.sort(key=key)
        self.properties.sort(key=key)
        self.call_dependency_facts.sort(key=key)
        self.access_dependency_facts.sort(key=key)
        return self


type Vast = dict[str, Namespace]


def build_vast(config: Config, facts: list[Fact]) -> Vast:
    shelve = ShelfByType().accept(filter_stable_dependencies(facts, config)).sort()
    namespaces: Vast = {}
    relevant_roots = {_get_root_namespace(namespace.fullname) for namespace in shelve.namespaces}
    _logger.debug("Root dependencies: #%i, %s", len(relevant_roots), relevant_roots)
    for namespace_fact in shelve.namespaces:
        namespace = Namespace(namespace_fact.fullname)
        namespaces[namespace_fact.fullname] = namespace
        parent = _get_parent(namespace_fact)
        if parent is not None:
            namespaces[parent].namespaces.append(namespace)

    classes: dict[str, Class] = {}
    for class_fact in shelve.classes:
        class_ = Class(
            class_fact.name, [], [], [], [], class_fact.reference, class_fact.isPublic, class_fact.isContract
        )
        classes[class_fact.fullname] = class_
        parent = _get_parent(class_fact)
        if parent in classes:
            classes[parent].child_classes.append(class_)
        elif parent in namespaces:
            namespaces[parent].classes.append(class_)
        else:
            raise NotImplementedError

    return {
        fullname: namespace for fullname, namespace in namespaces.items() if _get_root_namespace(fullname) == fullname
    }


def _get_root_namespace(fullname: str) -> str:
    if "." in fullname:
        return fullname[: fullname.find(".")]
    return fullname


def _get_name(fullname: str) -> str:
    if "." in fullname:
        return fullname[fullname.rfind(".") :]
    return fullname


@overload
def _get_parent(fact: NamespaceFact) -> str | None: ...


@overload
def _get_parent(fact: PropertyFact | FunctionFact | ClassFact | AccessDependencyFact | CallDependencyFact) -> str: ...


def _get_parent(fact: Fact) -> str | None:
    if "." in fact.fullname:
        return fact.fullname[: fact.fullname.rfind(".")]
    return None


def filter_stable_dependencies(facts: list[Fact], config: Config) -> list[Fact]:
    _logger.debug("filter_stable_dependencies - starting with %i facts", len(facts))
    references_by_unstable_dependency: set[str] = set()
    relevant_dependencyies: list[Fact] = []
    stable_dependencies: list[Fact] = []
    for fact in facts:
        root_namespace = _get_root_namespace(fact.fullname)
        if (config.selected_namespaces is not None and root_namespace in config.selected_namespaces) or (
            config.selected_namespaces is None and root_namespace not in config.stable_dependency_roots
        ):
            relevant_dependencyies.append(fact)
            references_by_unstable_dependency.update(fact.referenced_types)
        else:
            stable_dependencies.append(fact)
    relevant_dependencyies.extend(
        fact for fact in stable_dependencies if fact.fullname in references_by_unstable_dependency
    )

    _logger.debug("filter_stable_dependencies - ending with %i facts", len(relevant_dependencyies))
    return relevant_dependencyies
