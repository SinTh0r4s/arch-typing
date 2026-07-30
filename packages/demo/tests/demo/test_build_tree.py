from pathlib import Path

from arch_typing.language.parse_python import translate


def test_create_tree() -> None:
    package = Path(__file__).parent.parent.parent / "src" / "demo"
    namespaces = translate(package)
    pass
