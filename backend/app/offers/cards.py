"""The offer card sent to the browser."""

from collections.abc import Mapping
from typing import Literal

from pydantic import BaseModel

from app.offers.models import Offer
from app.partners.base import Details, Partner


class CardDetail(BaseModel):
    name: str
    label: str
    type: Literal["text", "date", "number"]
    required: bool
    value: str | None  # None: the card asks for it


class Card(BaseModel):
    shown_id: str
    offer_id: str
    title: str
    button: str
    details: list[CardDetail]


def usable_details(partner: Partner, details: Mapping[str, str]) -> Details:
    """Drop empty values and those the partner would refuse, such as a past date."""
    trimmed = {name: value.strip() for name, value in details.items()}
    filled = {name: value for name, value in trimmed.items() if value}
    problems = partner.validate(filled)
    return {name: value for name, value in filled.items() if name not in problems}


def build_card(shown_id: str, offer: Offer, details: Details) -> Card:
    title_words = {
        name: details.get(name, f"your {spec.label.lower()}") for name, spec in offer.details.items()
    }
    return Card(
        shown_id=shown_id,
        offer_id=offer.id,
        title=offer.card.title.format_map(title_words),
        button=offer.card.button,
        details=[
            CardDetail(
                name=name,
                label=spec.label,
                type=spec.type,
                required=spec.required,
                value=details.get(name),
            )
            for name, spec in offer.details.items()
        ],
    )
