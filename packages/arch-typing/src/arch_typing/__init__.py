from importlib.metadata import PackageNotFoundError, version

from arch_typing.markers import Module, contract, module

try:  # pragma: no cover - project setup
    __version__ = version(__name__)
except PackageNotFoundError:  # pragma: no cover - project setup
    __version__ = "0.0.0"  # fallback if executed in dev or shallow checkout


__all__ = ["Module", "contract", "module"]
