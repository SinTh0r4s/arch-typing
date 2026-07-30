from __future__ import annotations

from typing import TYPE_CHECKING

from mypy.build import (
    BuildManager,
    BuildResult,
    BuildSource,
    Graph,
    load_graph,
    process_graph,
)
from mypy.errors import Errors
from mypy.options import Options

if TYPE_CHECKING:
    from collections.abc import Callable


def build_with_ast_hook(
    sources: list[BuildSource],
    options: Options,
) -> BuildResult:
    errors = Errors(options)

    manager = BuildManager(
        data_dir=options.cache_dir,
        search_paths=...,
        ignore_prefix="",
        source_set=sources,
        reports=reports,
        errors=errors,
        options=options,
        version_id=version_id,
        plugin=plugin,
        plugins_snapshot=plugin_snapshot,
        flush_errors=flush_errors,
        fscache=fscache,
        stdout=stdout,
        stderr=stderr,
    )

    graph = load_graph(sources, manager, old_graph=None)

    #
    # This is the point where mypy has:
    # - parsed files
    # - resolved symbols
    # - populated FuncDef bodies
    # - nested functions still exist
    #
    process_graph(graph, manager)

    return BuildResult(graph=graph, manager=manager)
