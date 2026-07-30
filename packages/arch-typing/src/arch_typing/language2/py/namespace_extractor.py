import logging
from pathlib import Path

from arch_typing.language2.builder import Builder, CodeReference, NamespaceFact
from arch_typing.language2.interfaces import Context, Extractor
from arch_typing.language2.py.helper import get_parent

logger = logging.getLogger(__name__)


class NamespaceExtractor(Extractor):
    def __init__(self, builder: Builder) -> None:
        self._builder = builder

    def visit_namespace(self, name: str, fullname: str, context: Context) -> None:
        self._builder.add_fact(NamespaceFact(get_parent(fullname), name, _get_code_reference(context.file)))


def _get_code_reference(file_path: Path) -> CodeReference:
    try:
        with file_path.open("r", encoding="utf-8") as file:
            lines = file.read().splitlines()
        return CodeReference(
            file=file_path, start_line=1, end_line=len(lines), start_column=1, end_column=len(lines[-1]) if lines else 1
        )
    except Exception:  # noqa: BLE001  # pragma: no cover - no reachable as mypy must be able to read the file
        msg = f"Could not read file {file_path} to count lines"
        logger.warning(msg)
        return CodeReference(file=file_path, start_line=1, end_line=1, start_column=1, end_column=1)
