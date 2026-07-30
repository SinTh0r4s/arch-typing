import os

import demo.sub.sub.maul
from demo.log_io import LogReader
from demo.storage import Database, DatabaseAdapter

_PATH = os.path.split(demo.sub.sub.maul.darth())
_DATABASE: DatabaseAdapter = DatabaseAdapter()
Database().store_data()


def main() -> LogReader | None:
    print("Hello from demo!")  # noqa: T201
    return None


if __name__ == "__main__":
    main()
