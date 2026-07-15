from collections.abc import Sequence
from pathlib import Path

from d2_python import D2

from arch_typing.language.common import Namespace
from arch_typing.renderer.model import D2Namespace, is_stdlib_package


def render_graph(path: Path, namespaces: Sequence[Namespace]) -> None:
    d2 = D2()
    content = "\n".join(
        [
            D2Namespace(namespace).render()
            for namespace in namespaces
            if isinstance(namespace, Namespace) and not is_stdlib_package(namespace.fullname)  # pyright: ignore[reportUnnecessaryIsInstance]
        ]
    )
    d2.render(content, str(path.resolve()), layout="elk")
