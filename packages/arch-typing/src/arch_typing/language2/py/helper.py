from mypy.nodes import TypeInfo
from mypy.types import CallableType, Instance, NoneType, TupleType, Type, TypeAliasType, UnionType


def unpack_type(type_: Type) -> set[str]:
    def unpack(visited_types: set[Type], current_type: Type) -> set[TypeInfo]:
        if current_type in visited_types:
            return set()
        visited_types.add(current_type)
        match current_type:
            case NoneType():
                return {current_type}
            case Instance():
                # for arg in current_type.args:
                #    self._collected_referenced_types(arg)  # TODO: arg are generic references
                return {current_type.type}
            case CallableType():
                referenced_types = unpack(visited_types, current_type.ret_type)
                for arg in current_type.arg_types:
                    referenced_types.update(unpack(visited_types, arg))
                return referenced_types
            case TupleType() | UnionType():
                referenced_types: set[TypeInfo] = set()
                for item in current_type.items:
                    referenced_types.update(unpack(visited_types, item))
                return referenced_types
            case TypeAliasType():
                return unpack(visited_types, current_type.alias.target) if current_type.alias else set()
            case _:
                return set()

    def to_string(type_object: TypeInfo) -> str:
        match type_object:
            case NoneType():
                return "builtins.None"
            case _:
                return type_object.fullname

    return {to_string(found_type) for found_type in unpack(set(), type_)}


def type_to_str(type_: Type) -> str:
    return " | ".join(unpack_type(type_))


def get_parent(fullname: str) -> str | None:
    if "." in fullname:
        return fullname[: fullname.rfind(".")]
    return None
