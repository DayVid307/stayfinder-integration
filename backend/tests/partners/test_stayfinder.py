from urllib.parse import parse_qsl, urlsplit

import pytest

from app.partners.base import InvalidNotification, InvalidSignature, Notification
from app.partners.stayfinder import StayFinder

# The fixed clock in conftest.py says 2026-12-28, 00:30 UTC.
VALID = {"dest": "Rome", "checkin": "2027-01-08", "checkout": "2027-01-10", "adults": "2"}

# Computed outside our code, so the test doesn't repeat the implementation:
#   printf '%s' 'click-1|SF-1001|412.50|EUR' | openssl dgst -sha256 -hmac 'sf_test_secret_123'
SIGNED = [
    (
        Notification("click-1", "SF-1001", "412.50", "EUR"),
        "e766e77ff959039ccde93040db27c4826298657823622196d6cf7bd25170b9c5",
    ),
    (
        Notification("São+Paulo & co", "SF 10/02", "412.50", "EUR"),
        "bfd5f044e283619b9362d81c54ff7dec29d14d3a160ef5ad6fdc6e8051bfb388",
    ),
]


def as_query(notification: Notification, sig: str) -> dict[str, str]:
    return {**vars(notification), "sig": sig}


def test_link_has_every_parameter_encoded(stayfinder: StayFinder) -> None:
    link = stayfinder.build_link({**VALID, "dest": "São Paulo & co"}, subid="click-1")
    assert link == (
        "https://www.stayfinder.example/search?dest=S%C3%A3o%20Paulo%20%26%20co"
        "&checkin=2027-01-08&checkout=2027-01-10&adults=2&aff=AFF-7731&subid=click-1"
    )
    assert dict(parse_qsl(urlsplit(link).query))["dest"] == "São Paulo & co"


def test_valid_details_have_no_problems(stayfinder: StayFinder) -> None:
    assert stayfinder.validate(VALID) == {}


def test_every_missing_detail_is_reported(stayfinder: StayFinder) -> None:
    assert stayfinder.validate({}).keys() == stayfinder.detail_names


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"dest": ""}, {"dest"}),
        ({"dest": "  "}, {"dest"}),
        ({"dest": "x" * 100}, set()),
        ({"dest": "x" * 101}, {"dest"}),
        ({"dest": "\ud800"}, {"dest"}),  # half a surrogate pair: possible in JSON
        ({"checkin": "2026-12-27"}, set()),  # yesterday: still today for some users
        ({"checkin": "2026-12-26"}, {"checkin"}),
        ({"checkin": "20270108"}, {"checkin"}),
        ({"checkin": "2027-02-30"}, {"checkin"}),
        ({"checkin": "\ud800"}, {"checkin"}),
        ({"checkout": "soon"}, {"checkout"}),
        ({"checkout": "2027-01-08"}, {"checkout"}),  # same day
        ({"checkout": "2027-01-07"}, {"checkout"}),
        # Check-in is wrong, but check-out may be fine, so only ask for check-in again.
        ({"checkin": "2020-01-01"}, {"checkin"}),
        ({"checkin": "soon"}, {"checkin"}),
        ({"checkin": "2020-01-01", "checkout": "2020-01-03"}, {"checkin", "checkout"}),
        ({"adults": "1"}, set()),
        ({"adults": "99"}, set()),
        ({"adults": "0"}, {"adults"}),
        ({"adults": "100"}, {"adults"}),
        ({"adults": "-1"}, {"adults"}),
        ({"adults": "2\n"}, {"adults"}),
        ({"adults": "٢"}, {"adults"}),  # an Arabic 2
        ({"adults": "9" * 10_000}, {"adults"}),
        ({"rooms": "1"}, {"rooms"}),
    ],
)
def test_only_unusable_details_are_reported(
    stayfinder: StayFinder, changes: dict[str, str], expected: set[str]
) -> None:
    assert stayfinder.validate({**VALID, **changes}).keys() == expected


@pytest.mark.parametrize(("notification", "sig"), SIGNED)
def test_correct_signature_returns_the_values_unchanged(
    stayfinder: StayFinder, notification: Notification, sig: str
) -> None:
    assert stayfinder.read_notification(as_query(notification, sig)) == notification


@pytest.mark.parametrize(
    "changes",
    [
        {"subid": "click-2"},
        {"order_id": "SF-1002"},
        {"amount": "412.5"},  # the same number, but not the same text
        {"currency": "eur"},
        {"sig": ""},
        {"sig": "é"},
        {"sig": SIGNED[0][1].upper()},
    ],
)
def test_wrong_signature(stayfinder: StayFinder, changes: dict[str, str]) -> None:
    with pytest.raises(InvalidSignature) as error:
        stayfinder.read_notification({**as_query(*SIGNED[0]), **changes})
    assert SIGNED[0][1] not in str(error.value)


@pytest.mark.parametrize("name", ["subid", "order_id", "amount", "currency", "sig"])
def test_missing_parameter(stayfinder: StayFinder, name: str) -> None:
    query = as_query(*SIGNED[0])
    del query[name]
    with pytest.raises(InvalidNotification, match=name):
        stayfinder.read_notification(query)


def test_empty_order_id(stayfinder: StayFinder) -> None:
    with pytest.raises(InvalidNotification, match="order_id"):
        stayfinder.read_notification({**as_query(*SIGNED[0]), "order_id": ""})
