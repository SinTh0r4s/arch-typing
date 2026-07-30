import tempfile
from pathlib import Path
from typing import Final

from arch_typing.language2.builder import (
    Builder,
    ClassFact,
    CodeReference,
    FunctionFact,
    NamespaceFact,
    ParameterFact,
    PropertyFact,
)
from arch_typing.language2.interfaces import Config
from arch_typing.language2.mypy_visitor import MypyVisitor, create_module_mypy_graph
from arch_typing.language2.py.function_extractor import FunctionExtractor

_ROOT_MODULE: Final[str] = "example"


class _FunctionBuilder(Builder):
    def __init__(self) -> None:
        self.function_facts: list[FunctionFact] = []

    def add_fact(self, fact: PropertyFact | FunctionFact | ClassFact | NamespaceFact) -> None:
        assert isinstance(fact, FunctionFact)
        self.function_facts.append(fact)


def parse(module_content: str) -> tuple[Path, _FunctionBuilder]:
    with tempfile.TemporaryDirectory() as tmpdir:
        file_path = Path(tmpdir) / f"{_ROOT_MODULE}.py"
        with file_path.open(mode="w+", encoding="utf-8") as file:
            file.write(module_content)

        _, graph = create_module_mypy_graph(file_path)
    builder = _FunctionBuilder()
    visitor = MypyVisitor(Config(), [FunctionExtractor(builder)])
    visitor.visit_module(graph)
    return file_path, builder


def filter_facts(facts: list[FunctionFact]) -> list[FunctionFact]:
    return [fact for fact in facts if fact.owner.startswith(_ROOT_MODULE)]


def test_global_function() -> None:
    file_path, builder = parse("""
def global_function() -> None:
    pass
""")
    expected_fact = FunctionFact(
        owner=_ROOT_MODULE,
        name="global_function",
        fullname=f"{_ROOT_MODULE}.global_function",
        parameters=tuple[ParameterFact](),
        type_str="builtins.None",
        types=frozenset({"builtins.None"}),
        reference=(CodeReference(file=file_path, start_line=2, end_line=3, start_column=0, end_column=8)),
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    assert filter_facts(builder.function_facts) == [expected_fact]


def test_method() -> None:
    file_path, builder = parse("""
class Parent:
    def method(self) -> None:
        pass
""")
    expected_fact = FunctionFact(
        owner=f"{_ROOT_MODULE}.Parent",
        name="method",
        fullname=f"{_ROOT_MODULE}.Parent.method",
        parameters=tuple[ParameterFact](),
        type_str="builtins.None",
        types=frozenset({"builtins.None"}),
        reference=(CodeReference(file=file_path, start_line=3, end_line=4, start_column=4, end_column=12)),
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    assert filter_facts(builder.function_facts) == [expected_fact]


def test_overload() -> None:
    file_path, builder = parse("""
from typing import overload


@overload
def overloaded_function(value: str) -> int: ...


@overload
def overloaded_function(value: float) -> int: ...


def overloaded_function(value: str | float) -> int:
    return int(value)
""")
    overload_fact = FunctionFact(
        owner=_ROOT_MODULE,
        name="overload",
        fullname="typing.overload",
        parameters=(
            ParameterFact(
                name="func",
                type_str="",
                types=frozenset(),
                positional=True,
                optional=False,
            ),
        ),
        type_str="",
        types=frozenset(),
        reference="reexported",
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    takes_str_fact = FunctionFact(
        owner=_ROOT_MODULE,
        name="overloaded_function",
        fullname=f"{_ROOT_MODULE}.overloaded_function",
        parameters=(
            ParameterFact(
                name="value",
                type_str="builtins.str",
                types=frozenset(["builtins.str"]),
                positional=True,
                optional=False,
            ),
        ),
        type_str="builtins.int",
        types=frozenset(["builtins.int"]),
        reference=(CodeReference(file=file_path, start_line=6, end_line=6, start_column=0, end_column=47)),
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    takes_float_fact = FunctionFact(
        owner=_ROOT_MODULE,
        name="overloaded_function",
        fullname=f"{_ROOT_MODULE}.overloaded_function",
        parameters=(
            ParameterFact(
                name="value",
                type_str="builtins.float",
                types=frozenset(["builtins.float"]),
                positional=True,
                optional=False,
            ),
        ),
        type_str="builtins.int",
        types=frozenset(["builtins.int"]),
        reference=(CodeReference(file=file_path, start_line=10, end_line=10, start_column=0, end_column=49)),
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    assert filter_facts(builder.function_facts) == [overload_fact, takes_str_fact, takes_float_fact]


def test_function_in_function() -> None:
    file_path, builder = parse("""
def global_function() -> None:
    def internal_function() -> None:
        pass

    internal_function()
""")
    global_fact = FunctionFact(
        owner=_ROOT_MODULE,
        name="global_function",
        fullname=f"{_ROOT_MODULE}.global_function",
        parameters=tuple[ParameterFact](),
        type_str="builtins.None",
        types=frozenset({"builtins.None"}),
        reference=(CodeReference(file=file_path, start_line=2, end_line=6, start_column=0, end_column=12)),
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    internal_fact = FunctionFact(
        owner=_ROOT_MODULE,
        name="internal_function",
        fullname=f"{_ROOT_MODULE}.global_function.internal_function",
        parameters=tuple[ParameterFact](),
        type_str="builtins.None",
        types=frozenset({"builtins.None"}),
        reference=(CodeReference(file=file_path, start_line=3, end_line=6, start_column=0, end_column=12)),
        is_static=False,
        is_async=False,
        is_generator=False,
    )
    assert filter_facts(builder.function_facts) == [global_fact, internal_fact]
