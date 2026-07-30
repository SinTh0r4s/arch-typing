from mypy.nodes import ClassDef, TypeInfo

from arch_typing.language2.builder import Builder, ClassFact, CodeReference
from arch_typing.language2.interfaces import Context, Extractor
from arch_typing.language2.py.helper import unpack_type


class ClassExtractor(Extractor):
    def __init__(self, builder: Builder) -> None:
        self._builder = builder

    def visit_class_def(self, class_def: ClassDef | TypeInfo, context: Context) -> None:
        if isinstance(class_def, TypeInfo) and class_def.is_type_check_only:
            return
        if "<" in class_def.fullname:  # TODO: improve prefiltering for mypy injected types
            return

        bases = class_def.info.bases if isinstance(class_def, ClassDef) else class_def.bases
        inherited_types: set[str] = set()
        for base_type in bases:
            inherited_types |= unpack_type(base_type)

        self._builder.add_fact(
            ClassFact(
                context.parent,
                class_def.name,
                inherited_types,
                CodeReference(
                    file=context.file,
                    start_line=class_def.line,
                    end_line=class_def.end_line,
                    start_column=class_def.column,
                    end_column=class_def.end_column,
                ),
            )
        )
