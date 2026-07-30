from __future__ import annotations

import ast
from dataclasses import fields
from pathlib import Path
from typing import TYPE_CHECKING, cast

from mypy.build import Graph, build
from mypy.modulefinder import BuildSource
from mypy.nodes import (
    Block,
    CallExpr,
    ClassDef,
    FakeInfo,
    FuncDef,
    MemberExpr,
    MypyFile,
    NameExpr,
    StrExpr,
    SymbolTable,
    TypeInfo,
    Var,
)
from mypy.options import Options
from mypy.types import CallableType, Instance, Overloaded, TupleType, Type, TypeAliasType, UnionType

from arch_typing.language.common import (
    Class,
    CodeMapping,
    Function,
    Namespace,
    Parameter,
    Property,
)
from arch_typing.markers import Module

if TYPE_CHECKING:
    from collections.abc import Callable


def _to_module(path: Path, root: Path) -> str:
    relative_path = path.resolve().relative_to(root.parent.resolve())
    relative_path = relative_path.parent if relative_path.name == "__init__.py" else relative_path.with_suffix("")
    return ".".join(relative_path.parts)


def _create_ast(package_root: Path) -> tuple[str, Graph]:
    sources = [BuildSource(str(path), _to_module(path, package_root), None) for path in package_root.rglob("*.py")]

    options = Options()
    options.incremental = False
    options.export_types = True

    result = build(sources=sources, options=options)

    return package_root.name, result.graph


def _has_contract(class_def: ClassDef) -> bool:
    for decorator in class_def.decorators:
        if isinstance(decorator, NameExpr | MemberExpr) and decorator.fullname == "arch_typing.markers.contract":
            return True
    return False


def gather_contracts(graph: Graph) -> set[TypeInfo]:
    contracts: set[TypeInfo] = set()
    for state in graph.values():
        if state.tree is not None:
            for sym in state.tree.names.values():
                node = sym.node
                if isinstance(node, TypeInfo) and _has_contract(node.defn):
                    contracts.add(node.defn.info)
    return contracts


def translate(path: Path) -> dict[str, Namespace]:
    package_name, *graph = _create_ast(path)
    visitor = _TranslationVisitor(package_name, graph)
    visitor.gather_elements()
    return visitor.namespaces


def _get_file_name(module_name: str) -> Path:
    return Path("/".join(module_name.split(".")) + ".py")


class CallbackVisitor:
    def __init__(
        self,
        on_class: Callable[[ClassDef, Path, SymbolTable], None],
        on_func: Callable[[FuncDef], None],
        on_var: Callable[[Var], None],
    ) -> None:
        self._on_class = on_class
        self._on_func = on_func
        self._on_var = on_var

    def visit(self, tree: MypyFile) -> None:
        self._visit_table(tree.names, Path(tree.path))

    def _visit_table(self, table: SymbolTable, file: Path) -> None:
        for symbol in table.values():
            node = symbol.node
            if node is None:
                continue

            if isinstance(node, Var):
                self._on_var(node)

            elif isinstance(node, FuncDef):
                self._on_func(node)
                self._visit_block(node.body, file, table)

            elif isinstance(node, TypeInfo):
                self._on_class(node.defn, file, table)
                self._visit_table(node.names, file)

    def _visit_block(self, block: Block, file: Path, table: SymbolTable) -> None:
        for stmt in block.body:
            # Generic recursive walk over statement fields.
            for value in vars(stmt).values():
                self._visit_value(value, file, table)

    def _visit_value(self, value: object, file: Path, table: SymbolTable) -> None:
        if isinstance(value, FuncDef):
            if self._on_func is not None:
                self._on_func(value)
            self._visit_block(value.body, file, table)

        elif isinstance(value, Block):
            self._visit_block(value, file, table)

        elif isinstance(value, list):
            for item in cast("list[object]", value):
                self._visit_value(item, file, table)

        elif isinstance(value, tuple):
            for item in cast("tuple[object, ...]", value):
                self._visit_value(item, file, table)

        elif isinstance(value, ClassDef):
            if self._on_class is not None:
                self._on_class(value, file, table)

        elif isinstance(value, Var):
            if self._on_var is not None:
                self._on_var(value)

        elif hasattr(value, "__dict__"):
            for child in vars(value).values():
                self._visit_value(child, file, table)


def _get_parent(fullname: str) -> str:
    return fullname[: fullname.rfind(".")]


class _TranslationVisitor:
    def __init__(self, target_package_fullname: str, graph: Graph) -> None:
        super().__init__()
        self._graph = graph
        self._target_package_fullname = target_package_fullname
        self.namespaces: dict[str, Namespace] = {}
        self.classes: dict[str, Class] = {}
        self.functions: dict[str, Function] = {}
        self.properties: dict[str, Property] = {}
        self._referred_elements: set[str] = set()

    def gather_elements(self) -> None:
        for module_name, state in self._graph.items():
            if module_name.startswith(self._target_package_fullname) and state.tree is not None:
                visitor = CallbackVisitor(self.visit_class_def, self.visit_func_def, self.visit_var)
                visitor.visit(state.tree)
        self._resolve_references()
        self._mark_transitive_contracts()

    def _create_code_mapping(self, o: ClassDef | FuncDef | Var) -> CodeMapping | None:
        if self._is_internal(o.fullname):
            return None  # TODO
            # return CodeMapping(file=_get_file_name(o), line=o.line, column=o.column)  # noqa: ERA001
        return None

    def visit_class_def(self, o: ClassDef, file: Path, symbols: SymbolTable) -> None:
        if "<" in o.fullname:
            return
        is_marked_contract = False
        module: Module | None = None
        for decorator in o.decorators:
            if isinstance(decorator, NameExpr) and decorator.fullname == "arch_typing.markers.contract":
                is_marked_contract = True
            if (
                isinstance(decorator, CallExpr)
                and isinstance(decorator.callee, NameExpr)
                and decorator.callee.fullname == "arch_typing.markers.module"
            ):
                module = _get_module_info(symbols, decorator, file)
        inherited_references = {reference.type for reference in o.info.bases}
        self.classes[o.fullname] = Class(
            name=o.name,
            fullname=o.fullname,
            code_mapping=self._create_code_mapping(o),
            is_marked_contract=is_marked_contract,
            inherited_types=[reference.fullname for reference in inherited_references],
            module=module,
        )
        self._add_encountered(o.fullname, inherited_references.union({o.info}))

    def visit_func_def(self, o: FuncDef) -> None:
        match o.type:
            case CallableType():
                all_references: set[TypeInfo] = set()
                function = Function(
                    name=o.name,
                    fullname=o.fullname,
                    code_mapping=self._create_code_mapping(o),
                    is_static=o.is_static,
                    is_async=o.is_coroutine,
                )

                return_references = self._unpack_referenced_type(o.type.ret_type)
                function.return_types = [reference.fullname for reference in return_references]
                all_references.update(return_references)

                discard_first_parameter = o.is_class or not o.is_static
                for position, type_ in enumerate(o.type.arg_types[1:] if discard_first_parameter else o.type.arg_types):
                    parameter_references = self._unpack_referenced_type(type_)
                    function.parameters.append(
                        Parameter(
                            name=o.arguments[position].variable.name,
                            types=[reference.fullname for reference in parameter_references],
                        )
                    )
                    all_references.update(parameter_references)

                self.functions[o.fullname] = function
                all_references.add(o.info)
                self._add_encountered(o.fullname, all_references)
            case Overloaded():
                pass  # TODO
            case _:
                pass

    def visit_var(self, o: Var) -> None:
        if o.type is None:
            types: list[Class | str] = ["typing.Any"]
            field_references = {o.info}
        else:
            field_references = self._unpack_referenced_type(o.type)
            types = [reference.fullname for reference in field_references]
            field_references.add(o.info)
        self._add_encountered(o.fullname, field_references)
        self.properties[o.fullname] = Property(
            name=o.name, fullname=o.fullname, code_mapping=self._create_code_mapping(o), types=types
        )

    def _add_encountered(self, source_fullname: str, types: set[TypeInfo]) -> None:
        for type_ in types:
            if self._is_internal(source_fullname) and not isinstance(type_, FakeInfo):
                self._referred_elements.add(type_.fullname)
            # TODO: investigate if type is external and step into it once

    def _is_internal(self, fullname: str) -> bool:
        return fullname.startswith(self._target_package_fullname)

    def _get_namespace(self, module_name: str) -> Namespace:
        if module_name not in self.namespaces:
            name = module_name[module_name.rfind(".") + 1 :] if "." in module_name else module_name
            code_mapping = (
                CodeMapping(file=_get_file_name(module_name), line=1, column=1)
                if self._is_internal(module_name)
                else None
            )
            self.namespaces[module_name] = Namespace(name=name, fullname=module_name, code_mapping=code_mapping)
        return self.namespaces[module_name]

    def _resolve_references(self) -> None:
        for clazz in self.classes.values():
            parent = _get_parent(clazz.fullname)
            if parent in self.classes:
                self.classes[parent].classes[clazz.name] = clazz
                clazz.parent = self.classes[parent]
            else:
                namespace = self._get_namespace(parent)
                namespace.classes[clazz.name] = clazz
                clazz.parent = namespace
            clazz.inherited_types = [self.classes.get(cast("str", target), target) for target in clazz.inherited_types]

        for prop in self.properties.values():  # noqa: A001
            parent = _get_parent(prop.fullname)
            if parent in self.functions:
                self.functions[parent].content_references.append(prop)
                prop.parent = self.functions[parent]
            elif parent in self.classes:
                self.classes[parent].properties[prop.name] = prop
                prop.parent = self.classes[parent]
            else:
                namespace = self._get_namespace(parent)
                namespace.properties[prop.name] = prop
                prop.parent = namespace
            prop.types = [self.classes.get(cast("str", target), target) for target in prop.types]

        for function in self.functions.values():
            parent = _get_parent(function.fullname)
            if parent in self.functions:
                self.functions[parent].content_references.append(function)
                function.parent = self.functions[parent]
            elif parent in self.classes:
                self.classes[parent].methods[function.name] = function
                function.parent = self.classes[parent]
            else:
                namespace = self._get_namespace(parent)
                namespace.functions[function.name] = function
                function.parent = namespace
            function.return_types = [self.classes.get(cast("str", target), target) for target in function.return_types]
            for parameter in function.parameters:
                parameter.types = [self.classes.get(cast("str", target), target) for target in parameter.types]

    def _mark_transitive_contracts(self) -> None:
        for clazz in self.classes.values():
            if clazz.is_marked_contract:
                _add_to_contract(clazz.fullname, clazz)

    def _unpack_referenced_type(self, type_: Type) -> set[TypeInfo]:
        match type_:
            case Instance():
                # for arg in type_.args:
                #    self._collected_referenced_types(arg)  # TODO: arg are generic references
                return {type_.type}
            case CallableType():
                referenced_types = self._unpack_referenced_type(type_.ret_type)
                for arg in type_.arg_types:
                    referenced_types.update(self._unpack_referenced_type(arg))
                return referenced_types
            case TupleType() | UnionType():
                referenced_types: set[TypeInfo] = set()
                for item in type_.items:
                    referenced_types.update(self._unpack_referenced_type(item))
                return referenced_types
            case TypeAliasType():
                return self._unpack_referenced_type(type_.alias.target) if type_.alias else set()
            case _:
                return set()


def _add_to_contract(contract_fullname: str, clazz: Class) -> None:
    if contract_fullname in clazz.belongs_to_contracts:
        return  # prevent loops

    def add_classes(types: list[Class | str]) -> None:
        for type_ in types:
            if isinstance(type_, Class):
                _add_to_contract(contract_fullname, type_)

    clazz.belongs_to_contracts.add(contract_fullname)
    for method in clazz.methods.values():
        for parameter in method.parameters:
            add_classes(parameter.types)
        add_classes(method.return_types)
    for prop in clazz.properties.values():
        add_classes(prop.types)


def _get_module_info(symbols: SymbolTable, decorator: CallExpr, file: Path) -> Module:
    if len(decorator.args) != 1:
        msg = "expected one decorator argument"
        raise ValueError(msg)
    expr = decorator.args[0]

    # @mydecorator(Module(id="...", name="..."))
    if isinstance(expr, CallExpr):
        return _parse_module_call(expr)

    # @mydecorator(MODULE_REFERENCE)
    if isinstance(expr, NameExpr):
        symbol = symbols.get(expr.name)
        if symbol is None or symbol.node is None:
            msg = f"unknown symbol: {expr.name}"
            raise ValueError(msg)
        return resolve_module_constant(file, symbol.node.name)
    msg = "could not resolve module metadata"
    raise ValueError(msg)


def _parse_module_call(expr: CallExpr) -> Module:
    if not isinstance(expr.callee, NameExpr):
        msg = "expected Module(...)"
        raise TypeError(msg)
    if expr.callee.fullname != "arch_typing.markers.Module":
        msg = "expected Module(...)"
        raise ValueError(msg)

    values: dict[str, str] = {}
    for name, arg in zip(expr.arg_names, expr.args, strict=False):
        if name is not None:
            if not isinstance(arg, StrExpr):
                msg = f"{name} must be a string literal"
                raise ValueError(msg)
            values[name] = arg.value

    if any(name not in values for name in [field.name for field in fields(Module)]):
        msg = "missing Module fields"
        raise ValueError(msg)
    return Module(id=values["id"], name=values["name"])


def resolve_module_constant(file: Path, name: str) -> Module:
    tree = ast.parse(file.read_text())
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == name for target in node.targets
        ):
            return extract_module_call(node.value)
    msg = f"Cannot resolve {name}"
    raise ValueError(msg)


def extract_module_call(node: ast.expr) -> Module:
    if not isinstance(node, ast.Call):
        msg = "Expected Module(...)"
        raise TypeError(msg)

    if not isinstance(node.func, ast.Name):
        msg = "Expected Module(...)"
        raise TypeError(msg)

    if node.func.id != "Module":
        msg = "Expected Module(...)"
        raise ValueError(msg)

    result: dict[str, str] = {}
    for kw in node.keywords:
        if isinstance(kw.value, ast.Constant) and isinstance(kw.arg, str) and isinstance(kw.value.value, str):
            result[kw.arg] = kw.value.value
    return Module(id=result["id"], name=result["name"])
