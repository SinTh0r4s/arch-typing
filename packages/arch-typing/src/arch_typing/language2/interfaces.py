from abc import ABC, abstractmethod
from pathlib import Path

from mypy.nodes import ClassDef, FuncDef, SymbolTable, TypeInfo, Var

from arch_typing import contract


class Config:
    pass


class Context(ABC):
    @property
    @abstractmethod
    def file(self) -> Path: ...

    @property
    @abstractmethod
    def parent(self) -> str: ...

    @property
    @abstractmethod
    def config(self) -> Config: ...

    @property
    @abstractmethod
    def symbols(self) -> SymbolTable: ...


@contract
class Extractor:
    def visit_namespace(self, name: str, fullname: str, context: Context) -> None:
        return None

    def visit_class_def(self, class_def: ClassDef | TypeInfo, context: Context) -> None:
        return None

    def visit_func_def(self, func_def: FuncDef, context: Context) -> None:
        return None

    def visit_var(self, var: Var, context: Context) -> None:
        return None
