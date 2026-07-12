from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import tomlkit


@dataclass
class _ExecutionEnvironment:
    root: Path
    stubs: Path | None
    rules: dict[str, str]

    @staticmethod
    def from_pyproject(root: Path, pyproject: Path) -> _ExecutionEnvironment:
        config = tomlkit.parse(pyproject.read_text(encoding="utf-8"))
        if "tool" not in config or "basedpyright" not in config["tool"]:
            msg = f"{pyproject.relative_to(root)}: [tool.basedpyright] section must exist!"
            raise ValueError(msg)
        pyright_config = config["tool"]["basedpyright"]
        if pyright_config.get("typeCheckingMode") != "strict":
            msg = f'{pyproject.relative_to(root)}: [tool.basedpyright] - "typeCheckingMode" must be present and  "strict"'
            raise ValueError(msg)
        stubs_path = (
            pyproject.parent / pyright_config["stubPath"]
            if "stubPath" in pyright_config
            else None
        )
        rules = {
            key: value
            for key, value in pyright_config.items()
            if key not in {"typeCheckingMode", "stubPath"}
        }
        return _ExecutionEnvironment(
            root=pyproject.parent, stubs=stubs_path, rules=rules
        )

    def to_toml_object(self, project_root: Path) -> str:
        setup = f'root = "{self.root.relative_to(project_root).as_posix()}"'
        if self.stubs is not None:
            setup += (
                f', extraPaths = ["{self.stubs.relative_to(project_root).as_posix()}"]'
            )
        rules = [f'{key} = "{value}"' for key, value in self.rules.items()]
        return f"    {{ {', '.join([setup, *rules])} }}"


def collect_from_packages() -> str:
    root = Path.cwd()
    packages = root / "packages"
    environments = [
        _ExecutionEnvironment.from_pyproject(root, pyproject)
        for pyproject in sorted(packages.glob("*/pyproject.toml"))
    ]
    config_header = """[tool.basedpyright]
# BasedPyRight LSP requires a flattened config at the repository root. Individual packages are represented by
# executionEnvironments as the tool has no better monorepo support yet
typeCheckingMode = "strict"
executionEnvironments = [
"""
    config_tail = "\n]"
    return (
        config_header
        + ",\n".join([environment.to_toml_object(root) for environment in environments])
        + config_tail
    )
