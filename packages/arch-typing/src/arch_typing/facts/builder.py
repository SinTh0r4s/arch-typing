import logging
from dataclasses import dataclass, field
from typing import Self

from arch_typing.facts.config import Config
from arch_typing.facts.raw_facts import (
    AccessDependencyFact,
    CallDependencyFact,
    ClassFact,
    Fact,
    FunctionFact,
    NamespaceFact,
    PropertyFact,
)
from arch_typing.facts.vast import (
    AccessDependency,
    CallDependency,
    Class,
    Function,
    Namespace,
    Parameter,
    Property,
    Unknown,
    Vast,
)

_logger = logging.getLogger(__name__)


@dataclass
class SortedFacts:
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


@dataclass
class VastBuilder:
    namespaces: dict[str, Namespace] = field(default_factory=dict)
    classes: dict[str, Class] = field(default_factory=dict)
    functions: dict[str, Function] = field(default_factory=dict)
    properties: dict[str, Property] = field(default_factory=dict)
    unknowns: dict[str, Unknown] = field(default_factory=dict)
    unreachables: dict[str, Property | Function | Class | Unknown | Namespace] = field(default_factory=dict)

    def build(self, facts: SortedFacts) -> Vast:
        self._step1_create_objects(facts)
        self._step2_resolve_references(facts)
        self._step3_link_to_parents(facts)
        self._step4_link_unknowns_to_parents()
        self._step5_reduce_unreachables()

        return {
            namespace.name: namespace for fullname, namespace in self.namespaces.items() if namespace.name == fullname
        }

    def _step1_create_objects(self, facts: SortedFacts) -> None:
        for namespace_fact in facts.namespaces:
            self.namespaces[namespace_fact.fullname] = Namespace(namespace_fact.name, namespace_fact.reference)
        for class_fact in facts.classes:
            self.classes[class_fact.fullname] = Class(
                class_fact.name, class_fact.reference, class_fact.isPublic, class_fact.isContract
            )
        for function_fact in facts.functions:
            self.functions[function_fact.fullname] = Function(
                function_fact.name,
                function_fact.reference,
                function_fact.isStatic,
                function_fact.isAsync,
                function_fact.isPublic,
                function_fact.returnTypeStr,
            )
        for property_fact in facts.properties:
            self.properties[property_fact.fullname] = Property(
                property_fact.name,
                property_fact.reference,
                property_fact.isStatic,
                property_fact.isPublic,
                property_fact.typeStr,
            )

    def _get_object(self, scope_fullname: str) -> Namespace | Class | Function | Unknown:
        if scope_fullname in self.functions:
            return self.functions[scope_fullname]
        if scope_fullname in self.classes:
            return self.classes[scope_fullname]
        if scope_fullname in self.namespaces:
            return self.namespaces[scope_fullname]
        if scope_fullname not in self.unknowns:
            self.unknowns[scope_fullname] = Unknown(scope_fullname)
        return self.unknowns[scope_fullname]

    def _get_parent(self, child_fullname: str) -> Namespace | Class | Function | Unknown | None:
        if "." in child_fullname:
            return self._get_object(child_fullname[: child_fullname.rfind(".")])
        return None

    def _resolve_type_reference(self, reference_fullname: str) -> Class | Unknown:
        if reference_fullname in self.classes:
            return self.classes[reference_fullname]
        if reference_fullname not in self.unknowns:
            self.unknowns[reference_fullname] = Unknown(reference_fullname)
        return self.unknowns[reference_fullname]

    def _resolve_call_reference(self, reference_fullname: str) -> Class | Function | Unknown:
        if reference_fullname in self.classes:
            return self.classes[reference_fullname]
        if reference_fullname in self.functions:
            return self.functions[reference_fullname]
        if reference_fullname not in self.unknowns:
            self.unknowns[reference_fullname] = Unknown(reference_fullname)
        return self.unknowns[reference_fullname]

    def _resolve_access_reference(self, reference_fullname: str) -> Namespace | Class | Function | Property | Unknown:
        if reference_fullname in self.namespaces:
            return self.namespaces[reference_fullname]
        if reference_fullname in self.classes:
            return self.classes[reference_fullname]
        if reference_fullname in self.functions:
            return self.functions[reference_fullname]
        if reference_fullname in self.properties:
            return self.properties[reference_fullname]
        if reference_fullname not in self.unknowns:
            self.unknowns[reference_fullname] = Unknown(reference_fullname)
        return self.unknowns[reference_fullname]

    def _step2_resolve_references(self, facts: SortedFacts) -> None:  # noqa: C901
        for class_fact in facts.classes:
            class_ = self.classes[class_fact.fullname]
            for inherited_type in class_fact.inheritedTypes:
                class_.inherited_types.append(self._resolve_type_reference(inherited_type))

        for function_fact in facts.functions:
            function = self.functions[function_fact.fullname]
            for return_type_reference in function_fact.returnTypes:
                function.return_types.append(self._resolve_type_reference(return_type_reference))
                function.parameters = [
                    Parameter(
                        parameter.name,
                        parameter.typeStr,
                        [self._resolve_type_reference(parameter_type) for parameter_type in parameter.types],
                    )
                    for parameter in function_fact.parameters
                ]

        for property_fact in facts.properties:
            property_ = self.properties[property_fact.fullname]
            property_.types = [self._resolve_type_reference(property_type) for property_type in property_fact.types]

        for call_fact in facts.call_dependency_facts:
            parent = self._get_object(call_fact.scopeFullname)
            for reference_fullname in call_fact.referenced_types:
                if reference_fullname not in parent.call_dependencies:
                    parent.call_dependencies[reference_fullname] = CallDependency(
                        self._resolve_type_reference(reference_fullname)
                    )
                parent.call_dependencies[reference_fullname].references.add(call_fact.reference)

        for access_fact in facts.access_dependency_facts:
            parent = self._get_object(access_fact.scopeFullname)
            for reference_fullname in access_fact.types:
                if reference_fullname not in parent.access_dependencies:
                    parent.access_dependencies[reference_fullname] = AccessDependency(
                        self._resolve_type_reference(reference_fullname)
                    )
                parent.access_dependencies[reference_fullname].references.add(access_fact.reference)

    def _step3_link_to_parents(self, facts: SortedFacts) -> None:  # noqa: C901, PLR0912
        for namespace_fact in facts.namespaces:
            namespace = self.namespaces[namespace_fact.fullname]
            parent = self._get_parent(namespace_fact.fullname)
            match parent:
                case Namespace() | Unknown():
                    parent.namespaces.append(namespace)
                case Class() | Function():
                    self.unreachables[namespace_fact.fullname] = namespace
                case None:
                    pass

        for class_fact in facts.classes:
            class_ = self.classes[class_fact.fullname]
            parent = self._get_parent(class_fact.fullname)
            match parent:
                case Namespace() | Class() | Unknown():
                    parent.classes.append(class_)
                case Function():
                    self.unreachables[class_fact.fullname] = class_
                case None:
                    _logger.warning("Class '%s' is also a root namespace -> discarded", class_fact.fullname)

        for function_fact in facts.functions:
            function = self.functions[function_fact.fullname]
            parent = self._get_parent(function_fact.fullname)
            match parent:
                case Namespace() | Class() | Unknown():
                    parent.functions.append(function)
                case Function():
                    self.unreachables[function_fact.fullname] = function
                case None:
                    _logger.warning("Function '%s' is also a root namespace -> discarded", function_fact.fullname)

        for property_fact in facts.properties:
            property_ = self.properties[property_fact.fullname]
            parent = self._get_parent(property_fact.fullname)
            match parent:
                case Namespace() | Class() | Unknown():
                    parent.properties.append(property_)
                case Function():
                    self.unreachables[property_fact.fullname] = property_
                case None:
                    _logger.warning("Property '%s' is also a root namespace -> discarded", property_fact.fullname)

    def _step4_link_unknowns_to_parents(self) -> None:
        remaining_unknowns = list(self.unknowns.keys())
        while remaining_unknowns:
            fullname = remaining_unknowns.pop()
            unknown = self.unknowns[fullname]
            if "." not in fullname:
                continue
            parent_fullname = fullname[: fullname.find(".")]
            if parent_fullname in self.functions:
                self.unreachables[fullname] = unknown
            if parent_fullname in self.classes:
                self.classes[parent_fullname].unknowns.append(unknown)
            if parent_fullname in self.namespaces:
                self.namespaces[parent_fullname].unknowns.append(unknown)
            if parent_fullname not in self.unknowns:
                remaining_unknowns.append(parent_fullname)
                self.unknowns[parent_fullname] = Unknown(parent_fullname)
            self.unknowns[parent_fullname].unknowns.append(unknown)

    def _step5_reduce_unreachables(self) -> None:
        pass


def build_vast(config: Config, facts: list[Fact]) -> Vast:
    return VastBuilder().build(SortedFacts().accept(filter_stable_dependencies(facts, config)))


def filter_stable_dependencies(facts: list[Fact], config: Config) -> list[Fact]:
    _logger.debug("filter_stable_dependencies - starting with %i facts", len(facts))
    references_by_unstable_dependency: set[str] = set()
    relevant_dependencyies: list[Fact] = []
    stable_dependencies: list[Fact] = []
    for fact in facts:
        root_namespace = fact.scopeFullname.split(".")[0]
        if (config.selected_namespaces is not None and root_namespace in config.selected_namespaces) or (
            config.selected_namespaces is None and root_namespace not in config.stable_dependency_roots
        ):
            relevant_dependencyies.append(fact)
            references_by_unstable_dependency.update(fact.referenced_types)
        else:
            stable_dependencies.append(fact)
    relevant_dependencyies.extend(
        fact for fact in stable_dependencies if fact.scopeFullname in references_by_unstable_dependency
    )

    _logger.debug("filter_stable_dependencies - ending with %i facts", len(relevant_dependencyies))
    return relevant_dependencyies
