from typing import overload


@overload
def overloaded_function(value: str) -> int: ...


@overload
def overloaded_function(value: list[str]) -> int: ...


def overloaded_function(value: str | list[str]) -> int:
    return len(value)


class Class:
    def __init__(self) -> None:
        pass

    def __new__(cls) -> None:
        super().__new__(cls)

    def _private_method(self) -> None:
        pass

    def public_method(self) -> None:
        pass

    @classmethod
    def class_method(cls) -> None:
        pass

    @staticmethod
    def static_method() -> None:
        pass

    def with_return_type(self) -> int:
        return 0

    def with_parameter(self, parameter: str) -> None:
        pass

    def with_optional_parameter(self, parameter: str = "value") -> None:
        pass

    def parent_function(self) -> None:
        def function_in_function() -> None:
            pass
