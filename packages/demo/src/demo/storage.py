from abc import ABC, abstractmethod
from enum import Flag
from typing import ClassVar

from arch_typing import contract
from arch_typing.markers import Module, module


@contract
class Storage(ABC):
    @abstractmethod
    def store(self) -> None: ...


class InMemoryStorage(Storage):
    def store(self) -> None:
        pass


@contract
class Database:
    def store_data(self) -> None:
        def internal() -> Flag:
            pass

        internal()
        i: int = 0
        pass


class DatabaseAdapter(Storage):
    public_int: int

    def __init__(self, i: int) -> None:
        self._db = Database()
        self.public_int = i

    def store(self) -> None:
        self._db.store_data()


class WebStorage(Storage):
    def store(self) -> None:
        pass


randy_random = Module(id="randy_random", name="RANDOM!!")


@module(randy_random)
class SomethingRandom:
    y: ClassVar[int] = 3


@module(Module(id="in_place", name="INPLACE!!"))
class SomethingInPlace:
    pass
