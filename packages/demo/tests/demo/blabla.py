from pathlib import Path

from arch_typing.language.parse_python import translate
from arch_typing.renderer.render import render_graph

demo_root = Path(__file__).parent.parent.parent / "src" / "demo"
typer_root = Path(r"C:\Users\Sinthoras\Documents\repos\typer\typer")
namespaces = translate(demo_root)

graph_svg = Path(__file__).parent / "test.svg"
render_graph(graph_svg, list(namespaces.values()))
pass
