"""Keeps the current offer rules in memory and refreshes them from the file."""

import asyncio
import logging
from collections.abc import Mapping
from pathlib import Path
from time import monotonic

from app.offers.config import OffersFileError, load_offers_file
from app.offers.models import Offer, OffersConfig
from app.partners.base import Partner

REFRESH_SECONDS = 10

logger = logging.getLogger(__name__)


class OffersStore:
    def __init__(self, path: Path, partners: Mapping[str, Partner]) -> None:
        """Raises OffersFileError if the file is invalid, which stops the app at startup."""
        self._path = path
        self._partners = partners
        self._config = self._load()
        self._next_check = monotonic() + REFRESH_SECONDS
        self._last_error: str | None = None

    async def current(self) -> OffersConfig:
        """The rules to use for one whole request. Re-reads the file if the last check is old."""
        if monotonic() >= self._next_check:
            # Set before waiting, so other requests use the rules we have instead of reading too.
            self._next_check = monotonic() + REFRESH_SECONDS
            await self._refresh()
        return self._config

    async def _refresh(self) -> None:
        try:
            self._config = await asyncio.to_thread(self._load)
        except Exception as error:  # whatever went wrong, the last good rules still work
            message = f"{type(error).__name__}: {error}"
            # The next check fails the same way until the file is fixed. Log each problem once.
            if message != self._last_error:
                logger.error("Keeping the last good offer rules. %s", message)
            self._last_error = message
        else:
            if self._last_error is not None:
                logger.info("The offers file is valid again")
            self._last_error = None

    def _load(self) -> OffersConfig:
        config = load_offers_file(self._path)
        for offer in config.offers:
            self._check_partner(offer)
        return config

    def _check_partner(self, offer: Offer) -> None:
        """Every click would fail if the partner needs a detail that the card doesn't insist on."""
        where = f"{self._path}: offer {offer.id}"
        if offer.partner not in self._partners:
            raise OffersFileError(f"{where} has unknown partner {offer.partner!r}")
        needed = self._partners[offer.partner].detail_names
        if offer.details.keys() != needed:
            raise OffersFileError(f"{where} must list exactly these details: {', '.join(sorted(needed))}")
        optional = [name for name, spec in offer.details.items() if not spec.required]
        if optional:
            raise OffersFileError(f"{where} must have required: true for: {', '.join(optional)}")
