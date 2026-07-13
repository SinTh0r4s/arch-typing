from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime
from enum import Enum

from arch_typing import contract


class LogLevel(Enum):
    DEBUG = 1
    INFO = 2
    WARNING = 3
    ERROR = 4


@dataclass
class LogLine(ABC):
    timestamp: datetime
    log_level: LogLevel
    message: str
    source: str


@contract
class LogReader(ABC):
    @abstractmethod
    def read(self) -> LogLine: ...
