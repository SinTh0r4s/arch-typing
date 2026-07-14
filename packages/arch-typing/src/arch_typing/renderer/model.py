from __future__ import annotations

from abc import ABC, abstractmethod
from typing import TYPE_CHECKING

from jinja2 import Environment, PackageLoader

from arch_typing.language.common import Class

if TYPE_CHECKING:
    from arch_typing.language.common import Function, Parameter, Property


def _to_str(items: list[Class | str]) -> list[str]:
    return [(item.fullname if isinstance(item, Class) else item).replace('"', "'") for item in items]

def _render_annotated(target: str, types: list[str]) -> str:
    if types:
        return f'"{target}": {" | ".join(types)}'
    return target


class _D2Element(ABC):
    @abstractmethod
    def render(self) -> str: ...

    @property
    @abstractmethod
    def dependencies(self) -> list[str]: ...


class D2Property(_D2Element):
    def __init__(self, prop: Property) -> None:
        self._name = prop.name.replace('"', "'")
        self._types = _to_str(prop.types)

    def render(self) -> str:
        return _render_annotated(self._name, self._types)

    @property
    def dependencies(self) -> list[str]:
        return self._types


class D2Parameter(_D2Element):
    def __init__(self, parameter: Parameter) -> None:
        self._name = parameter.name.replace('"', "'")
        self._types = _to_str(parameter.types)

    def render(self) -> str:
        return _render_annotated(self._name, self._types)

    @property
    def dependencies(self) -> list[str]:
        return self._types


class D2Function(_D2Element):
    def __init__(self, function: Function) -> None:
        self._name = function.name.replace('"', "'")
        self._parameters = [D2Parameter(parameter) for parameter in function.parameters]
        self._return_types = _to_str(function.return_types)

    def render(self) -> str:
        body = f"{self._name}({', '.join([parameter.render() for parameter in self._parameters])})"
        return _render_annotated(body, self._return_types)

    @property
    def dependencies(self) -> list[str]:
        types = self._return_types
        for parameter in self._parameters:
            types += parameter.dependencies
        return types


class D2Class(_D2Element):
    _template = Environment(loader=PackageLoader("arch_typing", "renderer")).get_template("class.d2.j2")  # noqa: S701
    def __init__(self, clazz: Class) -> None:
        self._name = clazz.fullname.replace('"', "'")
        self._inherited_types = _to_str(clazz.inherited_types)
        self._constructor = D2Function(clazz.constructor) if clazz.constructor else None
        self._properties = [D2Property(prop) for prop in clazz.properties.values()]
        self._methods = [D2Function(method) for method in clazz.methods.values()]

    def _render_class(self) -> str:
        return D2Class._template.render(clazz=self)

    def _render_relationships(self) -> str:
        return "\n".join([f'"{self._name}" -> "{dependency}"' for dependency in self.dependencies])

    def render(self) -> str:
        return f"{self._render_class()}\n{self._render_relationships()}"

    @property
    def dependencies(self) -> list[str]:
        types = self._inherited_types
        if self._constructor is not None:
            types += self._constructor.dependencies
        for prop in self._properties:
            types += prop.dependencies
        for method in self._methods:
            types += method.dependencies
        return list(set(types))
