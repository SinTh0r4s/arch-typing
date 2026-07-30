from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, cast

from mypy.build import Graph, build
from mypy.modulefinder import BuildSource
from mypy.nodes import Block, ClassDef, Decorator, FuncDef, OverloadedFuncDef, SymbolTable, TypeInfo, Var
from mypy.options import Options

from arch_typing.language2.interfaces import Config, Context, Extractor

if TYPE_CHECKING:
    from collections.abc import Sequence


def _to_module(path: Path, root: Path) -> str:
    relative_path = path.resolve().relative_to(root.parent.resolve())
    relative_path = relative_path.parent if relative_path.name == "__init__.py" else relative_path.with_suffix("")
    return ".".join(relative_path.parts)


def create_package_mypy_graph(package_root: Path) -> tuple[str, Graph]:
    return package_root.name, _create_mypy_graph(
        [BuildSource(str(path), _to_module(path, package_root), None) for path in package_root.rglob("*.py")]
    )


def create_module_mypy_graph(module: Path) -> tuple[str, Graph]:
    return module.stem, _create_mypy_graph([BuildSource(str(module), module.stem, None)])


def _create_mypy_graph(sources: list[BuildSource]) -> Graph:
    options = Options()
    options.incremental = False
    options.export_types = True

    result = build(sources=sources, options=options)

    return result.graph


class MypyVisitor:
    # Mypy visitors work great, but cannot be extended due to mypyc issues so they are unusable and we need our own
    class _Context(Context):
        def __init__(self, config: Config, file: Path, symbols: SymbolTable, parent: str) -> None:
            self._config = config
            self._file = file
            self._symbols = symbols
            self._parent = parent

        @property
        def file(self) -> Path:
            return self._file

        @property
        def parent(self) -> str:
            return self._parent

        def enter_child(self, parent: str, symbols: SymbolTable | None = None) -> MypyVisitor._Context:
            return MypyVisitor._Context(self._config, self._file, self._symbols if symbols is None else symbols, parent)

        @property
        def config(self) -> Config:
            return self._config

        @property
        def symbols(self) -> SymbolTable:
            return self._symbols

    def __init__(self, config: Config, extractors: Sequence[Extractor]) -> None:
        self._config = config
        self._extractors = extractors

    def visit_module(self, graph: Graph) -> None:
        for module_name, state in graph.items():
            if state.tree is not None:
                context = MypyVisitor._Context(self._config, Path(state.tree.path), state.tree.names, module_name)
                for extractor in self._extractors:
                    extractor.visit_namespace(module_name, state.id, context)
                self._visit_table(context)

    def _visit_table(self, context: _Context) -> None:
        for symbol in context.symbols.values():
            node = symbol.node
            if node is None:
                continue

            if isinstance(node, Var):
                for extractor in self._extractors:
                    extractor.visit_var(node, context)

            elif isinstance(node, FuncDef):
                for extractor in self._extractors:
                    extractor.visit_func_def(node, context)
                self._visit_block(node.body, context.enter_child(node.fullname))

            elif isinstance(node, OverloadedFuncDef):
                for overload in node.items:
                    match overload:
                        case Decorator():
                            for extractor in self._extractors:
                                extractor.visit_func_def(overload.func, context)
                        case FuncDef():
                            raise NotImplementedError
                match node.impl:
                    case FuncDef():
                        self._visit_block(node.impl.body, context.enter_child(node.fullname))
                    case Decorator():
                        raise NotImplementedError
                    case None:
                        pass  # incomplete overloads & stub files

            elif isinstance(node, TypeInfo):
                for extractor in self._extractors:
                    extractor.visit_class_def(node, context)
                self._visit_table(context.enter_child(node.fullname, node.names))

    def _visit_block(self, block: Block, context: _Context) -> None:
        for stmt in block.body:
            # Generic recursive walk over statement fields.
            for value in vars(stmt).values():
                self._visit_value(value, context)

    def _visit_value(self, value: object, context: _Context) -> None:  # noqa: C901
        if isinstance(value, FuncDef):
            for extractor in self._extractors:
                extractor.visit_func_def(value, context.enter_child(value.fullname))
            self._visit_block(value.body, context)

        elif isinstance(value, Block):
            self._visit_block(value, context)

        elif isinstance(value, list | tuple):
            for item in cast("Sequence[object]", value):
                self._visit_value(item, context)

        elif isinstance(value, ClassDef):
            for extractor in self._extractors:
                extractor.visit_class_def(value, context.enter_child(value.fullname))

        elif isinstance(value, Var):
            for extractor in self._extractors:
                extractor.visit_var(value, context)

        elif hasattr(value, "__dict__"):
            for child in vars(value).values():
                self._visit_value(child, context)
