from mypy.nodes import FuncDef, ClassDef, FakeInfo, FUNC_NO_INFO
from mypy.types import CallableType

from arch_typing.language2.builder import Builder, CodeReference, FunctionFact, ParameterFact
from arch_typing.language2.interfaces import Context, Extractor
from arch_typing.language2.py.helper import type_to_str, unpack_type


class FunctionExtractor(Extractor):
    def __init__(self, builder: Builder) -> None:
        self._builder = builder

    def visit_func_def(self, func_def: FuncDef, context: Context) -> None:
        if func_def.is_mypy_only:
            return
        match func_def.type:
            case CallableType():
                self._analyze_callable(func_def, func_def.type, context)
            case _:
                pass

    def _analyze_callable(self, func_def: FuncDef, callable_type: CallableType, context: Context) -> None:
        return_type_str = type_to_str(callable_type.ret_type)
        return_types = unpack_type(callable_type.ret_type)

        is_standalone_function = func_def.info == FUNC_NO_INFO or isinstance(func_def.info.defn, FakeInfo)
        omit_first_parameter = is_standalone_function or func_def.is_static
        parameters = [
            ParameterFact(
                name=func_def.arguments[position].variable.name,
                type_str=type_to_str(type_),
                types=frozenset(unpack_type(type_)),
                positional=func_def.arguments[position].kind.is_positional(),
                optional=func_def.arguments[position].kind.is_optional(),
            )
            for position, type_ in enumerate(
                callable_type.arg_types[1:] if omit_first_parameter else callable_type.arg_types
            )
        ]

        self._builder.add_fact(
            FunctionFact(
                context.parent,
                func_def.name,
                func_def.fullname,
                tuple(parameters),
                return_type_str,
                frozenset(return_types),
                (
                    CodeReference(
                        file=context.file,
                        start_line=func_def.line,
                        end_line=func_def.end_line,
                        start_column=func_def.column,
                        end_column=func_def.end_column,
                    )
                    if func_def.fullname.startswith(context.parent)
                    else "reexported"
                ),
                is_static=func_def.is_static,
                is_async=func_def.is_coroutine,
                is_generator=func_def.is_generator | func_def.is_async_generator,
            )
        )
