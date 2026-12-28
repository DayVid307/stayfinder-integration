import pytest

from fake_stayfinder.bookings import InvalidTrip, read_trip
from tests.fake_stayfinder.conftest import TRIP


@pytest.mark.parametrize(
    ("checkout", "adults", "amount"),
    [("2027-01-11", "2", "412.50"), ("2027-01-10", "2", "275.00"), ("2027-01-09", "99", "6806.25")],
)
def test_price(checkout: str, adults: str, amount: str) -> None:
    assert read_trip({**TRIP, "checkout": checkout, "adults": adults}).amount == amount


def test_subid_is_cut_to_64_characters() -> None:
    assert read_trip({**TRIP, "subid": "a" * 64 + "b"}).subid == "a" * 64


def test_long_city_is_accepted() -> None:
    assert read_trip({**TRIP, "dest": "ã" * 100}).dest == "ã" * 100


@pytest.mark.parametrize("name", TRIP)
def test_every_parameter_is_required(name: str) -> None:
    without = {key: value for key, value in TRIP.items() if key != name}
    for params in (without, {**TRIP, name: ""}):
        with pytest.raises(InvalidTrip, match=f"Missing: {name}"):
            read_trip(params)


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"checkin": "soon"}, "checkin must be a real date"),
        ({"checkin": "20270108"}, "checkin must be a real date"),
        ({"checkout": "2027-02-30"}, "checkout must be a real date"),
        ({"checkout": "2027-01-08"}, "checkout must be after checkin"),
        ({"adults": "0"}, "adults"),
        ({"adults": "100"}, "adults"),
        ({"adults": "two"}, "adults"),
    ],
)
def test_unusable_values(change: dict[str, str], message: str) -> None:
    with pytest.raises(InvalidTrip, match=message):
        read_trip({**TRIP, **change})
