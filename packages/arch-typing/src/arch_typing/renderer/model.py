from __future__ import annotations

import sys
from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

from jinja2 import Environment, PackageLoader

from arch_typing.language.common import Class, Function, Namespace

if TYPE_CHECKING:
    from arch_typing.language.common import Parameter, Property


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


def _render_types(types: list[str]) -> str:
    return " | ".join(types)


def _escape_fullname(fullname: str) -> str:
    return f'"{'"."'.join(fullname.split("."))}"'


class _D2Element(ABC):
    @abstractmethod
    def render(self) -> str: ...

    @property
    @abstractmethod
    def dependencies(self) -> list[str]: ...


class D2Property(_D2Element):
    def __init__(self, prop: Property) -> None:
        self._name = prop.name
        self._types = _to_str(prop.types)

    def render(self) -> str:
        if self._types:
            return f'"{self._name}": {_render_types(self._types)}'
        return f'"{self._name}"'

    @property
    def dependencies(self) -> list[str]:
        return self._types


class D2Parameter(_D2Element):
    def __init__(self, parameter: Parameter) -> None:
        self._name = parameter.name
        self._types = _to_str(parameter.types)

    def render(self) -> str:
        return f"{self._name}: {' | '.join(self._types)}"

    @property
    def dependencies(self) -> list[str]:
        return self._types


class D2Method(_D2Element):
    def __init__(self, function: Function) -> None:
        self._name = function.name
        self._parameters = [D2Parameter(parameter) for parameter in function.parameters]
        self._return_types = _to_str(function.return_types)
        # TODO: content_references

    def render(self) -> str:
        return f"{self._name}({', '.join([parameter.render() for parameter in self._parameters])}): {_render_types(self._return_types)}"

    @property
    def dependencies(self) -> list[str]:
        types = self._return_types
        for parameter in self._parameters:
            types += parameter.dependencies
        return types


class D2Class(_D2Element):
    _template = _JINJA_ENV.get_template("class.d2.j2")

    def __init__(self, clazz: Class) -> None:
        self._name = clazz.name
        self._fullname = _escape_fullname(clazz.fullname)
        self._inherited_types = _to_str(clazz.inherited_types)
        self._constructor = D2Method(clazz.constructor) if clazz.constructor else None
        self._properties = [D2Property(prop) for prop in clazz.properties.values()]
        self._methods = [D2Method(method) for method in clazz.methods.values()]

    def _render_class(self) -> str:
        return D2Class._template.render(clazz=self)

    def _render_relationships(self) -> str:
        return "\n".join([f"{self._fullname} -> {dependency}" for dependency in self.dependencies])

    def _render_inheritances(self) -> str:
        types = [type_ for type_ in self._inherited_types if not type_.startswith("builtins.")]
        return "\n".join(
            [f"{parent} <- {self._fullname}: {{source-arrowhead: {{shape: diamond}} }}" for parent in types]
        )

    def render(self) -> str:
        return f"{self._render_class()}\n{self._render_relationships()}\n{self._render_inheritances()}"

    @property
    def dependencies(self) -> list[str]:
        types: list[str] = []
        if self._constructor is not None:
            types += self._constructor.dependencies
        for prop in self._properties:
            types += prop.dependencies
        for method in self._methods:
            types += method.dependencies
        return [type_ for type_ in set(types) if not is_stdlib_package(type_)]


class D2Function(_D2Element):
    _template = _JINJA_ENV.get_template("function.d2.j2")

    def __init__(self, function: Function) -> None:
        self._fullname = _escape_fullname(function.fullname)
        self._name = function.name
        self._parameters = [D2Parameter(parameter) for parameter in function.parameters]
        self._return_types = _to_str(function.return_types)
        # TODO: content_references

    def _render_signature(self) -> str:
        return f"{self._name}({', '.join([parameter.render() for parameter in self._parameters])}): {_render_types(self._return_types)}"

    def render(self) -> str:
        return self._template.render(function=self)

    @property
    def dependencies(self) -> list[str]:
        types = self._return_types
        for parameter in self._parameters:
            types += parameter.dependencies
        return types


class D2Namespace(_D2Element):
    _template = _JINJA_ENV.get_template("namespace.d2.j2")

    def __init__(self, namespace: Namespace) -> None:
        self._name = namespace.name
        self._fullname = _escape_fullname(namespace.fullname)
        self._classes = [D2Class(clazz) for clazz in namespace.classes.values() if isinstance(clazz, Class)]
        self._functions = [
            D2Function(function) for function in namespace.functions.values() if isinstance(function, Function)
        ]
        # TODO: content_references

    def render(self) -> str:
        return self._template.render(namespace=self)

    @property
    def dependencies(self) -> list[str]:
        return []
