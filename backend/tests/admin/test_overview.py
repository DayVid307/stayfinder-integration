import json
import sqlite3
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.settings import Settings


class Data:
    """Inserts rows with only the values a test cares about. Later rows get later times."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self.conn = conn
        self.rows = 0

    def next_time(self) -> str:
        self.rows += 1
        return f"2026-12-28T10:00:00.{self.rows:06}Z"

    def shown(self, shown_id: str, surface: str = "chat", vendor: str | None = None) -> None:
        self.conn.execute(
            "INSERT INTO offers_shown VALUES (?, 'hotels', 'stayfinder', ?, ?, 'user-1', 'talk-1', ?, ?)",
            (shown_id, surface, vendor, '{"dest": "Rome"}', self.next_time()),
        )

    def click(self, click_id: str, shown_id: str) -> None:
        self.conn.execute(
            "INSERT INTO clicks VALUES (?, ?, ?, ?)",
            (click_id, shown_id, '{"dest": "São Paulo"}', self.next_time()),
        )

    def booking(
        self,
        order_id: str,
        click_id: str | None,
        times_received: int = 1,
        conflict: dict[str, str] | None = None,
    ) -> None:
        self.conn.execute(
            """
            INSERT INTO bookings (partner, order_id, subid, click_id, amount, currency, received_at,
                                  times_received, last_conflict)
            VALUES ('stayfinder', ?, ?, ?, '412.50', 'EUR', ?, ?, ?)
            """,
            (
                order_id,
                click_id or "unknown",
                click_id,
                self.next_time(),
                times_received,
                json.dumps(conflict) if conflict else None,
            ),
        )


@pytest.fixture
def data(client: TestClient, app_settings: Settings) -> Iterator[Data]:
    # `client` has started the app, so the tables exist.
    conn = sqlite3.connect(app_settings.database_path, autocommit=True)
    yield Data(conn)
    conn.close()


def get_overview(client: TestClient) -> Any:
    response = client.get("/api/admin/overview")
    assert response.status_code == 200
    return response.json()


def test_empty_database(client: TestClient) -> None:
    nothing = {"shown": 0, "clicked": 0, "bookings": 0, "click_rate": None, "booking_rate": None}
    assert get_overview(client) == {
        "performance": {"chat": nothing, "site": nothing, "unlinked_bookings": 0},
        "clicks": {"total": 0, "rows": []},
        "bookings": {"total": 0, "repeated": 0, "conflicts": 0, "rows": []},
    }


def test_several_clicks_and_bookings_on_one_offer_are_not_counted_twice(
    client: TestClient, data: Data
) -> None:
    for shown_id in ("a", "b", "c", "d"):
        data.shown(shown_id)
    data.click("a1", "a")
    data.click("a2", "a")
    data.click("b1", "b")
    data.booking("1", "a1")
    data.booking("2", "a1")
    data.booking("3", "a2")

    assert get_overview(client)["performance"]["chat"] == {
        "shown": 4,
        "clicked": 2,
        "bookings": 3,
        "click_rate": 0.5,
        "booking_rate": 0.5,
    }


def test_surfaces_and_unlinked_bookings_are_counted_apart(client: TestClient, data: Data) -> None:
    data.shown("chat-1")
    data.shown("site-1", "site", "staybook.example")
    data.click("click-1", "site-1")
    data.booking("1", "click-1")
    data.booking("2", None)

    performance = get_overview(client)["performance"]
    assert performance["chat"] == {
        "shown": 1,
        "clicked": 0,
        "bookings": 0,
        "click_rate": 0,
        "booking_rate": None,
    }
    assert performance["site"] == {
        "shown": 1,
        "clicked": 1,
        "bookings": 1,
        "click_rate": 1,
        "booking_rate": 1,
    }
    assert performance["unlinked_bookings"] == 1


def test_booking_leads_to_its_click_and_offer(client: TestClient, data: Data) -> None:
    data.shown("shown-1", "site", "staybook.example")
    data.click("click-1", "shown-1")
    data.booking("order-1", "click-1")

    click = {
        "id": "click-1",
        "created_at": "2026-12-28T10:00:00.000002Z",
        "details": {"dest": "São Paulo"},
        "offer": {
            "shown_id": "shown-1",
            "offer_id": "hotels",
            "partner": "stayfinder",
            "surface": "site",
            "vendor_domain": "staybook.example",
            "user_id": "user-1",
            "details": {"dest": "Rome"},
            "created_at": "2026-12-28T10:00:00.000001Z",
        },
    }
    overview = get_overview(client)
    assert overview["clicks"]["rows"] == [{**click, "bookings": 1}]
    assert overview["bookings"]["rows"] == [
        {
            "id": 1,
            "partner": "stayfinder",
            "order_id": "order-1",
            "subid": "click-1",
            "amount": "412.50",
            "currency": "EUR",
            "received_at": "2026-12-28T10:00:00.000003Z",
            "times_received": 1,
            "last_conflict": None,
            "click": click,
        }
    ]


def test_repeats_conflicts_and_unlinked_bookings(client: TestClient, data: Data) -> None:
    conflict = {"subid": "unknown", "amount": "500.00", "currency": "EUR", "received_at": "later"}
    data.booking("repeated", None, times_received=3)
    data.booking("conflict", None, conflict=conflict)

    bookings = get_overview(client)["bookings"]
    assert (bookings["total"], bookings["repeated"], bookings["conflicts"]) == (2, 1, 1)
    newest, oldest = bookings["rows"]
    assert (newest["order_id"], newest["last_conflict"], newest["click"]) == ("conflict", conflict, None)
    assert (oldest["order_id"], oldest["times_received"]) == ("repeated", 3)


def test_only_the_newest_rows_are_returned_but_all_are_counted(client: TestClient, data: Data) -> None:
    data.shown("shown-1")
    for number in range(101):
        data.click(f"click-{number}", "shown-1")
    data.booking("order-0", None, times_received=2)
    for number in range(1, 101):
        data.booking(f"order-{number}", "click-0")

    overview = get_overview(client)
    clicks, bookings = overview["clicks"], overview["bookings"]
    assert (clicks["total"], len(clicks["rows"]), clicks["rows"][0]["id"]) == (101, 100, "click-100")
    assert (bookings["total"], len(bookings["rows"]), bookings["repeated"]) == (101, 100, 1)
    assert bookings["rows"][0]["order_id"] == "order-100"
    # The click is too old for the list of clicks, but its bookings still show it.
    assert bookings["rows"][0]["click"]["id"] == "click-0"
    assert overview["performance"]["chat"]["bookings"] == 100
