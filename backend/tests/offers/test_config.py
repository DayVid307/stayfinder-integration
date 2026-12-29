from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml

from app.offers.config import OffersFileError, load_offers_file


def test_shipped_file_is_valid(offers_file: Path) -> None:
    offer = load_offers_file(offers_file).offers[0]
    assert offer.id == "stayfinder-hotels"
    # The unquoted 2 in the file becomes text.
    assert offer.show_on.chat.simple_sentence_match[0].details["adults"] == "2"


def test_unquoted_date_becomes_text(offers_file: Path, tmp_path: Path) -> None:
    changed = tmp_path / "offers.yaml"
    changed.write_text(offers_file.read_text().replace("next_weekend_start", "2027-01-08"))
    sentence = load_offers_file(changed).offers[0].show_on.chat.simple_sentence_match[0]
    assert sentence.details["checkin"] == "2027-01-08"


def sentence_details(offer: Any) -> Any:
    return offer["show_on"]["chat"]["simple_sentence_match"][0]["details"]


def first_vendor(offer: Any) -> Any:
    return offer["show_on"]["sites"]["vendors"][0]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda o: o.update(enabeld=True), "enabeld"),
        (lambda o: o.pop("limits"), "limits"),
        (lambda o: o.update(enabled="yes"), "enabled"),
        (lambda o: o["limits"].update(share_of_users=101), "share_of_users"),
        (lambda o: o["limits"].update(max_per_user_per_day=-1), "max_per_user_per_day"),
        (lambda o: o["details"]["dest"].update(type="city"), "type"),
        (lambda o: sentence_details(o).update(city="Rome"), "unknown details: city"),
        (lambda o: sentence_details(o).update(dest=False), "put quotes around text"),
        (lambda o: sentence_details(o).update(checkin="soon"), "checkin is not a date"),
        (lambda o: sentence_details(o).update(checkin="20270108"), "checkin is not a date"),
        (lambda o: sentence_details(o).update(adults="two"), "adults is not a number"),
        (lambda o: sentence_details(o).update(dest="next_weekend_start"), "dest is not a text"),
        (lambda o: first_vendor(o)["fields"].update(city="c"), "unknown details: city"),
        (lambda o: first_vendor(o).update(domain="https://a.example"), "domain"),
        (lambda o: first_vendor(o).pop("gather_info_seconds"), "gather_info_seconds: Field required"),
        (lambda o: first_vendor(o).update(gather_info_seconds=0), "gather_info_seconds"),
        (lambda o: first_vendor(o).update(gather_info_seconds=3601), "gather_info_seconds"),
        (lambda o: first_vendor(o).update(gather_info_seconds="15"), "gather_info_seconds"),
        (lambda o: first_vendor(o).update(gather_info_seconds=15.5), "gather_info_seconds"),
        (lambda o: first_vendor(o).update(gather_info_seconds=True), "gather_info_seconds"),
        (lambda o: o["show_on"]["sites"].pop("must_have"), "must_have"),
        (lambda o: o["show_on"]["sites"].update(must_have=[]), "must_have"),
        (lambda o: o["show_on"]["sites"].update(must_have=["city"]), "must_have uses unknown details: city"),
        (
            lambda o: o["show_on"]["sites"]["vendors"][1]["fields"].pop("dest"),
            "vendor agodo.example must map: dest",
        ),
        (lambda o: o["card"].update(title="Hotels in {city}"), "unknown details: city"),
        (lambda o: o["card"].update(title="Hotels in {dest"), "title|expected '}'"),
        (lambda o: o["card"].update(title="Hotels in {dest:d}"), "nothing after the name"),
        (lambda o: o["card"].update(title="Hotels in {dest!r}"), "nothing after the name"),
    ],
)
def test_mistakes_are_rejected(
    offers_file: Path, tmp_path: Path, change: Callable[[Any], object], message: str
) -> None:
    content = yaml.safe_load(offers_file.read_text())
    change(content["offers"][0])
    changed = tmp_path / "offers.yaml"
    changed.write_text(yaml.safe_dump(content))
    with pytest.raises(OffersFileError, match=message):
        load_offers_file(changed)


def test_offer_ids_must_be_unique(offers_file: Path, tmp_path: Path) -> None:
    content = yaml.safe_load(offers_file.read_text())
    content["offers"] *= 2
    changed = tmp_path / "offers.yaml"
    changed.write_text(yaml.safe_dump(content))
    with pytest.raises(OffersFileError, match="unique"):
        load_offers_file(changed)


@pytest.mark.parametrize("content", [b"", b"offers: [", b"\xff\xfe", b"day: 2027-02-30"])
def test_unreadable_content(tmp_path: Path, content: bytes) -> None:
    broken = tmp_path / "offers.yaml"
    broken.write_bytes(content)
    with pytest.raises(OffersFileError):
        load_offers_file(broken)


def test_message_names_the_file_and_every_mistake(offers_file: Path, tmp_path: Path) -> None:
    content = yaml.safe_load(offers_file.read_text())
    content["offers"][0]["limits"] = {"share_of_users": 101, "max_per_user_per_day": -1}
    changed = tmp_path / "offers.yaml"
    changed.write_text(yaml.safe_dump(content))
    with pytest.raises(OffersFileError) as error:
        load_offers_file(changed)
    assert str(error.value) == (
        f"{changed}: "
        "offers.0.limits.share_of_users: Input should be less than or equal to 100; "
        "offers.0.limits.max_per_user_per_day: Input should be greater than or equal to 0"
    )


def test_missing_file(tmp_path: Path) -> None:
    with pytest.raises(OffersFileError):
        load_offers_file(tmp_path / "missing.yaml")
