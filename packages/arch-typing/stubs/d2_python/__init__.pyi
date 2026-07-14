from typing import Literal

class D2:
    def __init__(self) -> None: ...
    def render(self,
               input_source: str,
               output_file: str,
               format: Literal["svg", "png", "pdf"] = "svg",  # noqa: A002
               theme: int | str | None = None,
               layout: Literal["dagre", "elk"] = "dagre",
               pad: int = 100,
               dark_theme: int | None = None,
               sketch: bool = False,
               center: bool = False,
               scale: float = -1,
               bundle: bool = True,
               force_appendix: bool = False,
               timeout: int = 120,
               animate_interval: int = 0,
               target: str = "*",
               font_regular: str | None = None,
               font_italic: str | None = None,
               font_bold: str | None = None,
               font_semibold: str | None = None) -> None: ...
