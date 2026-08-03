from __future__ import annotations

import logging
from pathlib import Path

from arch_typing.facts.builder import build_vast
from arch_typing.facts.config import Config, UserConfig
from arch_typing.facts.inference_engine import infer_components
from arch_typing.facts.printer import vast_to_str
from arch_typing.facts.raw_facts import load

_logger = logging.getLogger(__name__)


def _set_up_logging() -> None:
    logging.basicConfig(format="%(asctime)s - %(name)s - %(levelname)s - %(message)s", level=logging.DEBUG)


def main() -> None:
    _set_up_logging()
    path = Path(r"C:\Users\Sinthoras\Documents\repos\arch-typing-py\output.json")
    config = UserConfig(selected_namespaces={"demo"})
    vast = build_vast(Config.from_user_config(config), load(path))
    _logger.info(f"VAST for 'demo':\n{vast_to_str(vast)}")
    module_members = infer_components(vast)
    pass


if __name__ == "__main__":
    main()
