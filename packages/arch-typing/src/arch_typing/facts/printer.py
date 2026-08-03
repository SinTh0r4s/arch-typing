import logging
from typing import Final

from arch_typing.facts.vast import Class, Function, Namespace, Property, Unknown, Vast

_logger = logging.getLogger(__name__)
_tab: Final[str] = "    "


def _format_property(property_: Property) -> str:
    access_modifier = "+" if property_.is_public else "-"
    return f"{access_modifier} {property_.name}: {property_.type_str}"


def _format_function(function: Function) -> str:
    access_modifier = "+" if function.is_public else "-"
    parameters = ", ".join(f"{parameter.name}: {parameter.type_str}" for parameter in function.parameters)
    dependencies = f"{len(function.call_dependencies)} / {len(function.access_dependencies)}"
    return f"{access_modifier} {function.name}({parameters}): {function.return_type_str}  == {dependencies}"


def _format_class(level: int, class_: Class) -> list[str]:
    access_modifier = "+" if class_.is_public else "-"
    dependencies = f"{len(class_.call_dependencies)} / {len(class_.access_dependencies)}"

    _static_properties = [property_ for property_ in class_.properties if property_.is_static]
    public_static_properties = [property_ for property_ in _static_properties if property_.is_public]
    private_static_properties = [property_ for property_ in _static_properties if not property_.is_public]

    _static_functions = [function for function in class_.functions if function.is_static]
    public_static_functions = [function for function in _static_functions if function.is_public]
    private_static_functions = [function for function in _static_functions if not function.is_public]

    _instance_properties = [property_ for property_ in class_.properties if not property_.is_static]
    public_instance_properties = [property_ for property_ in _instance_properties if property_.is_public]
    private_instance_properties = [property_ for property_ in _instance_properties if not property_.is_public]

    _instance_functions = [function for function in class_.functions if not function.is_static]
    public_instance_functions = [function for function in _instance_functions if function.is_public]
    private_instance_functions = [function for function in _instance_functions if not function.is_public]

    members: list[str] = []
    if _static_properties or _static_functions:
        members.append("static:")
        members.extend(
            f"{_tab}{_format_property(property_)}"
            for property_ in sorted(public_static_properties, key=lambda prop: prop.name)
        )
        members.extend(
            f"{_tab}{_format_property(property_)}"
            for property_ in sorted(private_static_properties, key=lambda prop: prop.name)
        )
        members.extend(
            f"{_tab}{_format_function(function)}"
            for function in sorted(public_static_functions, key=lambda func: func.name)
        )
        members.extend(
            f"{_tab}{_format_function(function)}"
            for function in sorted(private_static_functions, key=lambda func: func.name)
        )
    if _instance_properties or _instance_functions:
        members.append("instance:")
        members.extend(
            f"{_tab}{_format_property(property_)}"
            for property_ in sorted(public_instance_properties, key=lambda prop: prop.name)
        )
        members.extend(
            f"{_tab}{_format_property(property_)}"
            for property_ in sorted(private_instance_properties, key=lambda prop: prop.name)
        )
        members.extend(
            f"{_tab}{_format_function(function)}"
            for function in sorted(public_instance_functions, key=lambda func: func.name)
        )
        members.extend(
            f"{_tab}{_format_function(function)}"
            for function in sorted(private_instance_functions, key=lambda func: func.name)
        )
    if class_.classes:
        for child_class in sorted(class_.classes, key=lambda cls: cls.name):
            members.extend(_format_class(level + 1, child_class))

    return [
        f"{access_modifier} class {class_.name}:  ==  {dependencies}",
        *[f"{_tab * 2}{member}" for member in members],
    ]


def _format_container(level: int, container: Namespace | Unknown) -> list[str]:
    dependencies = f"{len(container.call_dependencies)} / {len(container.access_dependencies)}"

    public_properties = [property_ for property_ in container.properties if property_.is_public]
    private_properties = [property_ for property_ in container.properties if not property_.is_public]

    public_functions = [function for function in container.functions if function.is_public]
    private_functions = [function for function in container.functions if not function.is_public]

    public_classes = [class_ for class_ in container.classes if class_.is_public]
    private_classes = [class_ for class_ in container.classes if not class_.is_public]

    members: list[str] = []
    members.extend(_format_property(property_) for property_ in sorted(public_properties, key=lambda prop: prop.name))
    members.extend(_format_property(property_) for property_ in sorted(private_properties, key=lambda prop: prop.name))
    members.extend(_format_function(function) for function in sorted(public_functions, key=lambda func: func.name))
    members.extend(_format_function(function) for function in sorted(private_functions, key=lambda func: func.name))

    for child_class in sorted(public_classes, key=lambda cls: cls.name):
        members.extend(_format_class(level + 1, child_class))
    for child_class in sorted(private_classes, key=lambda cls: cls.name):
        members.extend(_format_class(level + 1, child_class))

    for unknown in sorted(container.unknowns, key=lambda unk: unk.fullname):
        members.extend(_format_container(level + 1, unknown))
    for unknown in sorted(container.namespaces, key=lambda ns: ns.name):
        members.extend(_format_container(level + 1, unknown))

    return [f"{container.name}:  ==  {dependencies}", *[f"{_tab}{member}" for member in members]]


def vast_to_str(vast: Vast) -> str:
    return "\n".join("\n".join(_format_container(0, container)) for container in vast.root_namespaces.values())
