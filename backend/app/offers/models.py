"""The shape of config/offers.yaml. A mistake in the file becomes a clear validation error."""

from datetime import date
from string import Formatter
from typing import Annotated, Literal, Self

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

# Prepared dates that are worked out when the offer is shown.
RELATIVE_DATES = {"next_weekend_start", "next_weekend_end"}


def _to_text(value: object) -> str:
    """YAML turns 2 into a number and 2027-01-08 into a date. We keep every value as text."""
    if isinstance(value, str):
        return value
    if type(value) is int or type(value) is date:  # not bool or datetime, their subclasses
        return str(value)
    raise ValueError("must be text, a whole number or a date; put quotes around text")


type DetailValue = Annotated[str, BeforeValidator(_to_text)]


class _Model(BaseModel):
    # strict: "yes" isn't a number. forbid: a misspelled field is an error, not ignored.
    model_config = ConfigDict(strict=True, extra="forbid", frozen=True)


class DetailSpec(_Model):
    type: Literal["text", "date", "number"]
    required: bool
    label: str


class Sentence(_Model):
    sentence: str = Field(min_length=1)
    details: dict[str, DetailValue]


class ChatRules(_Model):
    enabled: bool
    simple_sentence_match: list[Sentence]


class Vendor(_Model):
    domain: str = Field(pattern=r"^[a-z0-9.-]+$")  # a bare domain, not a URL
    # How long to collect details after a search. The limit catches milliseconds typed by mistake.
    gather_info_seconds: int = Field(ge=1, le=3600)
    fields: dict[str, str]  # our detail name to the vendor's URL parameter


class SiteRules(_Model):
    enabled: bool
    must_have: list[str] = Field(min_length=1)  # details an address needs to start the timer
    vendors: list[Vendor]


class ShowOn(_Model):
    chat: ChatRules
    sites: SiteRules


class CardText(_Model):
    title: str  # may contain {detail_name}
    button: str


class Limits(_Model):
    share_of_users: int = Field(ge=0, le=100)
    max_per_user_per_day: int = Field(ge=0)


class Offer(_Model):
    id: str = Field(min_length=1)
    enabled: bool
    partner: str
    priority: int
    details: dict[str, DetailSpec]
    show_on: ShowOn
    card: CardText
    limits: Limits

    @model_validator(mode="after")
    def _check_detail_names_and_values(self) -> Self:
        for sentence in self.show_on.chat.simple_sentence_match:
            where = f"sentence {sentence.sentence!r}"
            self._check_names(where, set(sentence.details))
            for name, value in sentence.details.items():
                if not _fits_type(value, self.details[name].type):
                    raise ValueError(f"{where}: {name} is not a {self.details[name].type}")

        must_have = set(self.show_on.sites.must_have)
        self._check_names("must_have", must_have)
        for vendor in self.show_on.sites.vendors:
            self._check_names(f"vendor {vendor.domain}", set(vendor.fields))
            unmapped = must_have - vendor.fields.keys()
            if unmapped:  # the offer could never appear on this site
                raise ValueError(f"vendor {vendor.domain} must map: {', '.join(sorted(unmapped))}")

        placeholders = set()
        for _, placeholder, format_spec, conversion in Formatter().parse(self.card.title):
            if format_spec or conversion:
                raise ValueError("card title: write placeholders as {name}, with nothing after the name")
            if placeholder is not None:
                placeholders.add(placeholder)
        self._check_names("card title", placeholders)
        return self

    def _check_names(self, where: str, names: set[str]) -> None:
        unknown = names - self.details.keys()
        if unknown:
            raise ValueError(f"{where} uses unknown details: {', '.join(sorted(unknown))}")


class OffersConfig(_Model):
    offers: list[Offer]

    @model_validator(mode="after")
    def _check_unique_ids(self) -> Self:
        ids = [offer.id for offer in self.offers]
        if len(ids) != len(set(ids)):
            raise ValueError("offer ids must be unique")
        return self


def _fits_type(value: str, detail_type: str) -> bool:
    if detail_type == "date":
        return value in RELATIVE_DATES or _is_iso_date(value)
    if detail_type == "number":
        return value.isdecimal()
    return value not in RELATIVE_DATES


def _is_iso_date(value: str) -> bool:
    try:
        # fromisoformat also accepts 20270108, so compare with the format we want.
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False
