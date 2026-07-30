from __future__ import annotations

import sys
from functools import cached_property
from typing import TYPE_CHECKING

from jinja2 import Environment, PackageLoader

from arch_typing.language.common import Class, Function, Namespace, Property

if TYPE_CHECKING:
    from arch_typing.language.common import Parameter


_JINJA_ENV = Environment(loader=PackageLoader("arch_typing", "renderer"))  # noqa: S701
_STDLIB_PACKAGES: set[str] = set(sys.stdlib_module_names) | {
    "arch_typing",
    "annotated_types",
    "typing_extensions",  # backports for various packages
    "importlib_metadata",
    "importlib_resources",
    "tomli",
    "exceptiongroup",
    "graphlib_backport",
    "zoneinfo",
}


def is_stdlib_package(package: str) -> bool:
    if "." in package:
        package = package[: package.find(".")]
    return package in _STDLIB_PACKAGES


def _to_str(items: list[Class | str]) -> list[str]:
    return [item.fullname if isinstance(item, Class) else item for item in items]


def _render_types(types: list[Class | str]) -> str:
    return " | ".join(_to_str(types))


def _escape_fullname(fullname: str) -> str:
    return f'"{'"."'.join(fullname.split("."))}"'


def _referrable_function_parent(function: Function) -> str:
    def find_parent(parent: Namespace | Class | Function | None) -> str:
        while not isinstance(parent, Namespace):
            if isinstance(parent, Class):
                return _escape_fullname(parent.fullname)
            if isinstance(parent, Function) and isinstance(parent.parent, Namespace):
                return _escape_fullname(parent.fullname)
            parent = parent.parent  # pyright: ignore[reportOptionalMemberAccess] - can only be None for root namespaces

        return _escape_fullname(parent.fullname)

    return find_parent(function.parent)


def _map_to_reference(item: Namespace | Class | Function | Property | str) -> str:
    match item:
        case Namespace() | Class():
            return _escape_fullname(item.fullname)
        case Function():
            return _escape_fullname(_referrable_function_parent(item))
        case Property():
            return _escape_fullname(item.parent.fullname)  # pyright: ignore[reportOptionalMemberAccess] - can only be None for root namespaces
        case str():
            return _escape_fullname(item)


class D2Property:
    def __init__(self, prop: Property) -> None:
        self._property = prop

    def render(self) -> str:
        if self._property.types:
            return f'"{self._property.name}": {_render_types(self._property.types)}'
        return f'"{self._property.name}"'

    @property
    def dependencies(self) -> list[str]:
        return _to_str(self._property.types)


class D2Parameter:
    def __init__(self, parameter: Parameter) -> None:
        self._parameter = parameter

    def render(self) -> str:
        return f"{self._parameter.name}: {' | '.join(_to_str(self._parameter.types))}"

    @property
    def dependencies(self) -> list[str]:
        return _to_str(self._parameter.types)


class D2Method:
    def __init__(self, function: Function) -> None:
        self._function = function

    @cached_property
    def _parameters(self) -> list[D2Parameter]:
        return [D2Parameter(parameter) for parameter in self._function.parameters]

    def render(self) -> str:
        body = f"{self._function.name}({', '.join([parameter.render() for parameter in self._parameters])})"
        if not self._function.return_types:
            return body
        return f"{body}: {_render_types(self._function.return_types)}"

    @property
    def dependencies(self) -> list[str]:
        types = _to_str(self._function.return_types)
        for parameter in self._parameters:
            types += parameter.dependencies
        return types

    @property
    def content_dependencies(self) -> list[str]:
        return [_map_to_reference(dependency) for dependency in self._function.content_references]


class D2Class:
    _template = _JINJA_ENV.get_template("class.d2.j2")

    def __init__(self, clazz: Class) -> None:
        self._class = clazz

    @property
    def is_part_of_contract(self) -> bool:
        return bool(self._class.belongs_to_contracts)

    @property
    def fullname(self) -> str:
        return _escape_fullname(self._class.fullname)

    @property
    def name(self) -> str:
        return self._class.name

    @cached_property
    def properties(self) -> list[D2Property]:
        return [D2Property(prop) for prop in self._class.properties.values()]

    @cached_property
    def methods(self) -> list[D2Method]:
        return [D2Method(method) for method in self._class.methods.values()]

    @cached_property
    def constructor(self) -> D2Method | None:
        if self._class.constructor:
            return D2Method(self._class.constructor)
        return None

    def _render_class(self) -> str:
        return D2Class._template.render(clazz=self)

    def _render_relationships(self) -> str:
        types: list[str] = []
        if self.constructor is not None:
            types += self.constructor.dependencies
        for prop in self.properties:
            types += prop.dependencies
        for method in self.methods:
            types += method.dependencies
        return "\n".join([f"{self.fullname} -> {type_}" for type_ in set(types) if not is_stdlib_package(type_)])

    def _render_content_dependencies(self) -> str:
        return "\n".join(
            [
                f"{self.fullname} -> {dependency}"
                for method in self.methods
                for dependency in method.content_dependencies
                if not is_stdlib_package(dependency)
            ]
        )

    def _render_inheritances(self) -> str:
        types = [type_ for type_ in _to_str(self._class.inherited_types) if not type_.startswith("builtins.")]
        return "\n".join(
            [f"{parent} <- {self.fullname}: {{source-arrowhead: {{shape: diamond}} }}" for parent in types]
        )

    def render(self) -> str:
        return f"{self._render_class()}\n{self._render_relationships()}\n{self._render_inheritances()}"


class D2Function:
    _template = _JINJA_ENV.get_template("function.d2.j2")

    def __init__(self, function: Function) -> None:
        self._function = function

    @cached_property
    def _parameters(self) -> list[D2Parameter]:
        return [D2Parameter(parameter) for parameter in self._function.parameters]

    @property
    def fullname(self) -> str:
        return _escape_fullname(self._function.fullname)

    def render_signature(self) -> str:
        body = f"{self._function.name}({', '.join([parameter.render() for parameter in self._parameters])})"
        if not self._function.return_types:
            return body
        return f"{body}: {_render_types(self._function.return_types)}"

    def render(self) -> str:
        return self._template.render(function=self)

    @property
    def dependencies(self) -> list[str]:
        types = _to_str(self._function.return_types)
        for parameter in self._parameters:
            types += parameter.dependencies
        return [_escape_fullname(type_) for type_ in types]

    @property
    def content_dependencies(self) -> list[str]:
        return [_map_to_reference(dependency) for dependency in self._function.content_references]


class D2Namespace:
    _template = _JINJA_ENV.get_template("namespace.d2.j2")

    def __init__(self, namespace: Namespace) -> None:
        self._namespace = namespace

    @property
    def fullname(self) -> str:
        return _escape_fullname(self._namespace.fullname)

    @property
    def classes(self) -> list[D2Class]:
        return [D2Class(clazz) for clazz in self._namespace.classes.values() if isinstance(clazz, Class)]

    @property
    def functions(self) -> list[D2Function]:
        return [
            D2Function(function) for function in self._namespace.functions.values() if isinstance(function, Function)
        ]

    @property
    def content_dependencies(self) -> list[str]:
        return [_map_to_reference(dependency) for dependency in self._namespace.content_references]

    @cached_property
    def properties(self) -> list[D2Property]:
        return [D2Property(prop) for prop in self._namespace.properties.values() if isinstance(prop, Property)]

    def render(self) -> str:
        return self._template.render(namespace=self)
