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
    except ValidationError as error:
        raise OffersFileError(f"{path}: {_describe(error)}") from error
    # ValueError covers bad encoding and impossible dates (2027-02-30).
    except (OSError, ValueError, yaml.YAMLError) as error:
        raise OffersFileError(f"{path}: {error}") from error


def _describe(error: ValidationError) -> str:
    """Each mistake with its place in the file: "offers.0.limits.share_of_users: Input should be ..."."""
    mistakes = []
    for mistake in error.errors():
        place = ".".join(str(part) for part in mistake["loc"]) or "whole file"
        mistakes.append(f"{place}: {mistake['msg']}")
    return "; ".join(mistakes)
