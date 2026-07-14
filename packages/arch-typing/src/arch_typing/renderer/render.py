from collections.abc import Sequence
from pathlib import Path

from d2_python import D2

from arch_typing.language.common import Class, Namespace
from arch_typing.renderer.model import D2Class


def render_graph(path: Path, namespaces: Sequence[Namespace])-> None:
    d2 = D2()
    content = "\n".join([D2Class(clazz).render() for namespace in namespaces for clazz in namespace.classes.values() if isinstance(clazz, Class)])
    d2.render(content, str(path.resolve()))
