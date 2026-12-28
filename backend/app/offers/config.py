from pathlib import Path

import yaml
from pydantic import ValidationError

from app.offers.models import OffersConfig


class OffersFileError(Exception):
    """The offers file can't be read or contains a mistake."""


def load_offers_file(path: Path) -> OffersConfig:
    try:
        content = yaml.safe_load(path.read_text(encoding="utf-8"))
        return OffersConfig.model_validate(content)
    except (OSError, UnicodeDecodeError, yaml.YAMLError, ValidationError) as error:
        raise OffersFileError(f"{path}: {error}") from error
