"""Checks a trip, works out its price and saves the order."""

import secrets
import sqlite3
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

from fake_stayfinder.clock import now
from fake_stayfinder.notifications import Values, save_notification, sign

PRICE_PER_ADULT_PER_NIGHT = Decimal("68.75")  # 2 adults for 3 nights cost 412.50
CURRENCY = "EUR"
MAX_ADULTS = 99
MAX_SUBID_LENGTH = 64


class InvalidTrip(Exception):
    """Parameters are missing or unusable. The message is safe to show."""


@dataclass(frozen=True)
class Trip:
    dest: str
    checkin: date
    checkout: date
    adults: int
    aff: str
    subid: str

    @property
    def nights(self) -> int:
        return (self.checkout - self.checkin).days

    @property
    def amount(self) -> str:
        return str(PRICE_PER_ADULT_PER_NIGHT * self.adults * self.nights)


def read_trip(params: Mapping[str, str]) -> Trip:
    """Read the parameters of a search link. The booking form sends the same ones."""
    names = ("dest", "checkin", "checkout", "adults", "aff", "subid")
    missing = [name for name in names if not params.get(name)]
    if missing:
        raise InvalidTrip(f"Missing: {', '.join(missing)}.")

    checkin, checkout = read_date(params, "checkin"), read_date(params, "checkout")
    if checkout <= checkin:
        raise InvalidTrip("checkout must be after checkin.")
    if params["adults"] not in [str(number) for number in range(1, MAX_ADULTS + 1)]:
        raise InvalidTrip(f"adults must be a number from 1 to {MAX_ADULTS}.")

    return Trip(
        dest=params["dest"],
        checkin=checkin,
        checkout=checkout,
        adults=int(params["adults"]),
        aff=params["aff"],
        subid=params["subid"][:MAX_SUBID_LENGTH],
    )


def read_date(params: Mapping[str, str], name: str) -> date:
    try:
        value = date.fromisoformat(params[name])
    except ValueError:
        value = None
    # fromisoformat() also accepts other forms, such as 20270108.
    if value is None or value.isoformat() != params[name]:
        raise InvalidTrip(f"{name} must be a real date, written YYYY-MM-DD.")
    return value


def save_order(
    conn: sqlite3.Connection, trip: Trip, booking_key: str, secret: str, target: str
) -> tuple[dict[str, Any], bool]:
    """Save the order with its unsent notification. Returns the order and whether it is new.

    A double click or a refresh repeats the booking key, and gets the first order back.
    """
    existing = conn.execute("SELECT * FROM orders WHERE booking_key = ?", (booking_key,)).fetchone()
    if existing:
        return dict(existing), False

    # Random, not counted up: if only this database were reset, a counter would reuse
    # order IDs that the notified side already knows.
    order_id = f"SF-{secrets.token_hex(6)}"
    signature = sign(secret, trip.subid, order_id, trip.amount, CURRENCY)
    values = Values(trip.subid, order_id, trip.amount, CURRENCY, signature)
    order = {
        "order_id": order_id,
        "booking_key": booking_key,
        "dest": trip.dest,
        "checkin": trip.checkin.isoformat(),
        "checkout": trip.checkout.isoformat(),
        "adults": trip.adults,
        "aff": trip.aff,
        "subid": trip.subid,
        "amount": trip.amount,
        "currency": CURRENCY,
        "notification_id": save_notification(conn, values, target),
        "created_at": now(),
    }
    conn.execute(
        """
        INSERT INTO orders VALUES (
            :order_id, :booking_key, :dest, :checkin, :checkout, :adults,
            :aff, :subid, :amount, :currency, :notification_id, :created_at
        )
        """,
        order,
    )
    return order, True
