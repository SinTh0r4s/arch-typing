from importlib.metadata import PackageNotFoundError, version

try:  # pragma: no cover - project setup
    __version__ = version(__name__)
except PackageNotFoundError:  # pragma: no cover - project setup
    __version__ = "0.0.0"  # fallback if executed in dev or shallow checkout
