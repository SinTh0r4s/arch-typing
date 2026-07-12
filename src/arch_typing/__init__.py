from collections.abc import Callable
from importlib.metadata import PackageNotFoundError, version

try:  # pragma: no cover - project setup
    __version__ = version(__name__)
except PackageNotFoundError:  # pragma: no cover - project setup
    __version__ = "0.0.0"  # fallback if executed in dev or shallow checkout


def contract[*P, T](func: Callable[[*P], T]) -> Callable[[*P], T]:
    return func


def module[*P, T](func: Callable[[*P], T]) -> Callable[[*P], T]:
    return func
