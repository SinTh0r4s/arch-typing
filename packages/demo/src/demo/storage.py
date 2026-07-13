from abc import ABC, abstractmethod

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
        pass


class DatabaseAdapter(Storage):
    def __init__(self) -> None:
        self._db = Database()

    def store(self) -> None:
        self._db.store_data()


class WebStorage(Storage):
    def store(self) -> None:
        pass


randy_random = Module(id="randy_random", name="RANDOM!!")


@module(randy_random)
class SomethingRandom:
    pass


@module(Module(id="in_place", name="INPLACE!!"))
class SomethingInPlace:
    pass
