from pathlib import Path

import yaml

from app.offers.models import OffersConfig


class OffersFileError(Exception):
    """The offers file can't be read or contains a mistake."""


def load_offers_file(path: Path) -> OffersConfig:
    try:
        content = yaml.safe_load(path.read_text(encoding="utf-8"))
        return OffersConfig.model_validate(content)
    # ValueError covers bad encoding, mistakes found by the models, and impossible dates (2027-02-30).
    except (OSError, ValueError, yaml.YAMLError) as error:
        raise OffersFileError(f"{path}: {error}") from error
