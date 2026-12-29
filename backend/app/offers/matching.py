"""Finds the offers that fit a chat message or a website."""

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, timedelta

from app.offers.models import Offer, OffersConfig
from app.partners.base import Details

FRIDAY = 4  # date.weekday() counts from Monday = 0


@dataclass(frozen=True)
class Match:
    offer: Offer
    details: Details  # what we know so far; may be incomplete or unusable


def chat_offers(config: OffersConfig) -> list[Offer]:
    """Offers enabled in chat, highest priority first. Equal priorities keep the file's order."""
    enabled = [offer for offer in config.offers if offer.enabled and offer.show_on.chat.enabled]
    return sorted(enabled, key=lambda offer: offer.priority, reverse=True)


def site_offers(config: OffersConfig) -> list[Offer]:
    """Offers enabled on websites, in the same order."""
    enabled = [offer for offer in config.offers if offer.enabled and offer.show_on.sites.enabled]
    return sorted(enabled, key=lambda offer: offer.priority, reverse=True)


def match_message(config: OffersConfig, message: str, today: date) -> list[Match]:
    """Find offers for a chat message. An AI that returns the same details could replace this."""
    matches = []
    for offer in chat_offers(config):
        for listed in offer.show_on.chat.simple_sentence_match:
            if _normalize(listed.sentence) == _normalize(message):
                matches.append(Match(offer, _resolve_dates(listed.details, today)))
                break  # one match per offer
    return matches


def match_site(config: OffersConfig, offer_id: str, domain: str, details: Mapping[str, str]) -> Match | None:
    """Check a match the browser made, because its rules may be old or its request made up.

    `domain` started the timer. Other listed sites may have added details that `domain` doesn't
    have in its own addresses, so every detail the offer defines is kept.
    """
    for offer in site_offers(config):
        for vendor in offer.show_on.sites.vendors:
            if offer.id == offer_id and vendor.domain == domain:
                known = {name: value for name, value in details.items() if name in offer.details}
                return Match(offer, known)
    return None


def _normalize(text: str) -> str:
    """Ignore case, surrounding spaces and repeated spaces."""
    return " ".join(text.split()).casefold()


def _resolve_dates(details: Mapping[str, str], today: date) -> Details:
    # On a Friday the remainder is 0, and we want the first Friday after today: 7 days later.
    days_until_friday = (FRIDAY - today.weekday()) % 7 or 7
    friday = today + timedelta(days=days_until_friday)
    dates = {
        "next_weekend_start": friday.isoformat(),
        "next_weekend_end": (friday + timedelta(days=2)).isoformat(),
    }
    return {name: dates.get(value, value) for name, value in details.items()}
