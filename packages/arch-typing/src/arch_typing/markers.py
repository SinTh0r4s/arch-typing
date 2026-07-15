from collections.abc import Callable
from dataclasses import dataclass
from typing import NotRequired, TypedDict, Unpack, overload


@dataclass(frozen=True)
class Module:
    id: str
    name: str


class Contract(TypedDict):
    id: NotRequired[str]


@overload
def contract[T](cls: T, /) -> T: ...


@overload
def contract[T](**kwargs: Unpack[Contract]) -> Callable[[T], T]: ...


def contract[T](cls: T | None = None, **kwargs: Unpack[Contract]) -> T | Callable[[T], T]:
    def contract_decorator(type_: T) -> T:
        type_.__arch_typing_contract = Contract(**kwargs)  # pyright: ignore[reportAttributeAccessIssue]  # noqa: SLF001
        return type_

    if cls is None:
        return contract_decorator
    return contract_decorator(cls)


@overload
def module[T](id: str, /) -> Callable[[T], T]: ...


@overload
def module[T](module: Module, /) -> Callable[[T], T]: ...


def module[T](metadata: str | Module, /) -> Callable[[T], T]:
    def module_decorator(type_: T) -> T:
        module = metadata if isinstance(metadata, Module) else Module(metadata, metadata)
        type_.__arch_typing_module = module  # pyright: ignore[reportAttributeAccessIssue]  # noqa: SLF001
        return type_

    return module_decorator
