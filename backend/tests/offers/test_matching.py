from datetime import date

import pytest

from app.offers.matching import match_message, match_site

from .conftest import OffersFile

TODAY = date(2027, 3, 3)


@pytest.mark.parametrize("message", ["shoes", "  SHOES \n", "trail   shoes FOR the weekend"])
def test_case_and_spaces_are_ignored(shoes: OffersFile, message: str) -> None:
    assert len(match_message(shoes.config(), message, TODAY)) == 1


@pytest.mark.parametrize("message", ["shoe", "shoes please", " "])
def test_unlisted_message(shoes: OffersFile, message: str) -> None:
    assert match_message(shoes.config(), message, TODAY) == []


@pytest.mark.parametrize(
    ("today", "friday", "sunday"),
    [
        ("2027-03-01", "2027-03-05", "2027-03-07"),  # Monday
        ("2027-03-02", "2027-03-05", "2027-03-07"),
        ("2027-03-03", "2027-03-05", "2027-03-07"),
        ("2027-03-04", "2027-03-05", "2027-03-07"),
        ("2027-03-05", "2027-03-12", "2027-03-14"),  # Friday: the following one
        ("2027-03-06", "2027-03-12", "2027-03-14"),
        ("2027-03-07", "2027-03-12", "2027-03-14"),
        ("2026-12-28", "2027-01-01", "2027-01-03"),  # into a new year
    ],
)
def test_weekend_dates(shoes: OffersFile, today: str, friday: str, sunday: str) -> None:
    prepared = shoes.offer["show_on"]["chat"]["simple_sentence_match"][1]["details"]
    for name, expected in (("next_weekend_start", friday), ("next_weekend_end", sunday)):
        prepared["pickup"] = name
        [match] = match_message(shoes.config(), "shoes", date.fromisoformat(today))
        assert match.details == {"size": "42", "pickup": expected}


def test_highest_priority_first_then_file_order(shoes: OffersFile) -> None:
    shoes.add_offer(id="low", priority=1)
    shoes.add_offer(id="high", priority=99)
    shoes.add_offer(id="same-as-first")
    matches = match_message(shoes.config(), "shoes", TODAY)
    assert [match.offer.id for match in matches] == ["high", "shoes", "same-as-first", "low"]


def test_site_match_keeps_only_details_the_offer_defines(shoes: OffersFile) -> None:
    sent = {"model": "Boot", "size": "42", "other": "x"}
    match = match_site(shoes.config(), "shoes", "boots.example", sent)
    assert match is not None
    assert match.details == {"model": "Boot", "size": "42"}  # boots.example itself maps no size


@pytest.mark.parametrize(
    ("offer_id", "domain"),
    [
        ("other", "shoes.example"),
        ("shoes", "notshoes.example"),
        ("shoes", "www.shoes.example"),
        ("shoes", "https://shoes.example"),
    ],
)
def test_site_match_needs_a_listed_offer_and_domain(shoes: OffersFile, offer_id: str, domain: str) -> None:
    assert match_site(shoes.config(), offer_id, domain, {}) is None
