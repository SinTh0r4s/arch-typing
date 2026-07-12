from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Callable


def contract[*P, T](func: Callable[[*P], T]) -> Callable[[*P], T]:
    return func


def module[*P, T](func: Callable[[*P], T]) -> Callable[[*P], T]:
    return func
