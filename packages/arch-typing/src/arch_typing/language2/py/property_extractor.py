from mypy.nodes import Var

from arch_typing.language2.builder import Builder, CodeReference, PropertyFact
from arch_typing.language2.interfaces import Context, Extractor
from arch_typing.language2.py.helper import type_to_str, unpack_type


class PropertyExtractor(Extractor):
    def __init__(self, builder: Builder) -> None:
        self._builder = builder

    def visit_var(self, var: Var, context: Context) -> None:
        if var.type is None:
            type_str = "typing.Any"
            types = {type_str}
        else:
            type_str = type_to_str(var.type)
            types = unpack_type(var.type)

        self._builder.add_fact(
            PropertyFact(
                context.parent,
                var.name,
                type_str,
                types,
                CodeReference(
                    file=context.file,
                    start_line=var.line,
                    end_line=var.end_line,
                    start_column=var.column,
                    end_column=var.end_column,
                ),
            )
        )
