from __future__ import annotations

import sys
from dataclasses import dataclass

_STDLIB_PACKAGES: set[str] = set(sys.stdlib_module_names) | {
    "arch_typing",
    "annotated_types",
    "typing_extensions",  # backports for various packages
    "importlib_metadata",
    "importlib_resources",
    "tomli",
    "exceptiongroup",
    "graphlib_backport",
    "zoneinfo",
}


@dataclass
class UserConfig:
    stable_dependency_roots: set[str] | None = None
    extend_stable_namespaces: set[str] | None = None
    selected_namespaces: set[str] | None = None


@dataclass
class Config:
    stable_dependency_roots: set[str]
    selected_namespaces: set[str] | None = None

    @staticmethod
    def from_user_config(user_config: UserConfig) -> Config:
        stable_dependency_roots = _STDLIB_PACKAGES.copy()
        if user_config.stable_dependency_roots:
            stable_dependency_roots = user_config.stable_dependency_roots
        if user_config.extend_stable_namespaces:
            stable_dependency_roots.update(user_config.extend_stable_namespaces)
        return Config(
            stable_dependency_roots=stable_dependency_roots,
            selected_namespaces=user_config.selected_namespaces,
        )
