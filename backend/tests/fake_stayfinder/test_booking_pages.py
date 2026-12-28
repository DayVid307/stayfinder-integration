"""The search, booking and confirmation pages, used as a browser would."""

import html
import re
import socket
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from typing import Any
from urllib.parse import parse_qsl, urlsplit

import pytest
from fastapi.testclient import TestClient

import fake_stayfinder.notifications
from fake_stayfinder.notifications import sign
from fake_stayfinder.server import create_app
from fake_stayfinder.settings import Settings
from tests.fake_stayfinder.conftest import TRIP, Receiver


def open_search(client: TestClient, trip: dict[str, str] = TRIP) -> dict[str, str]:
    """Open the search page and return its form's fields."""
    page = client.get("/search", params=trip)
    assert page.status_code == 200
    fields = re.findall(r'<input type="hidden" name="(\w+)" value="(.*?)">', page.text)
    return {name: html.unescape(value) for name, value in fields}


def sent(client: TestClient) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = client.get("/api/notifications").json()["notifications"]
    return entries


def test_booking_sends_a_signed_notification(fake_client: TestClient, receiver: Receiver) -> None:
    page = fake_client.post("/book", data=open_search(fake_client))

    assert page.status_code == 200
    assert "Booking confirmed" in page.text
    assert "notification was accepted" in page.text
    [request] = receiver.requests
    assert urlsplit(request).path == "/hook"
    values = dict(parse_qsl(urlsplit(request).query))
    order_id = values["order_id"]
    assert order_id in page.text
    assert values == {
        "subid": "click-1",
        "order_id": order_id,
        "amount": "412.50",
        "currency": "EUR",
        "sig": sign("sf_test_secret_123", "click-1", order_id, "412.50", "EUR"),
    }


def test_long_subid_is_cut_before_signing(fake_client: TestClient, receiver: Receiver) -> None:
    fake_client.post("/book", data=open_search(fake_client, {**TRIP, "subid": "é" * 70}))
    values = dict(parse_qsl(urlsplit(receiver.requests[0]).query))
    assert values["subid"] == "é" * 64
    assert values["sig"] == sign("sf_test_secret_123", "é" * 64, values["order_id"], "412.50", "EUR")


def test_refresh_does_not_book_again(fake_client: TestClient, receiver: Receiver) -> None:
    form = open_search(fake_client)
    first, second = fake_client.post("/book", data=form), fake_client.post("/book", data=form)
    assert first.text == second.text
    assert len(receiver.requests) == 1


def test_double_click_books_once(fake_client: TestClient, receiver: Receiver) -> None:
    receiver.delay_seconds = 0.5
    form = open_search(fake_client)
    with ThreadPoolExecutor() as pool:
        pages = list(pool.map(lambda _: fake_client.post("/book", data=form), range(2)))
    order_ids = {re.search(r"SF-\w+", page.text).group() for page in pages}  # type: ignore[union-attr]
    assert len(order_ids) == len(receiver.requests) == len(sent(fake_client)) == 1


def test_opening_the_search_again_books_again(fake_client: TestClient, receiver: Receiver) -> None:
    for _ in range(2):
        fake_client.post("/book", data=open_search(fake_client))
    assert len({entry["order_id"] for entry in sent(fake_client)}) == 2


def test_order_is_saved_before_sending(fake_client: TestClient, receiver: Receiver) -> None:
    receiver.delay_seconds = 1
    form = open_search(fake_client)
    with ThreadPoolExecutor() as pool:
        booking = pool.submit(fake_client.post, "/book", data=form)
        while not receiver.requests and not booking.done():
            time.sleep(0.01)
        [entry] = sent(fake_client)
        repeated = fake_client.post("/book", data=form)
        assert (entry["status_code"], entry["error"]) == (None, None)
        assert "no result yet" in repeated.text
        assert "was accepted" in booking.result().text


def test_unreachable_backend(fake_settings: Settings) -> None:
    with socket.create_server(("127.0.0.1", 0)) as unused:
        port = unused.getsockname()[1]
    settings = replace(fake_settings, notification_url=f"http://127.0.0.1:{port}/hook")
    with TestClient(create_app(settings)) as client:
        page = client.post("/book", data=open_search(client))
        assert page.status_code == 200
        assert "Booking confirmed" in page.text
        assert "Could not connect" in page.text
        [entry] = sent(client)
        assert (entry["status_code"], entry["error"]) == (None, "Could not connect")


def test_refused_notification_can_be_sent_again(fake_client: TestClient, receiver: Receiver) -> None:
    receiver.status = 500
    page = fake_client.post("/book", data=open_search(fake_client))
    assert "Booking confirmed" in page.text
    assert "the reply was 500" in page.text

    receiver.status = 200
    assert fake_client.post("/api/notifications/1/resend").json()["status_code"] == 200
    assert receiver.requests[0] == receiver.requests[1]


def test_slow_backend(fake_client: TestClient, receiver: Receiver, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fake_stayfinder.notifications, "SEND_TIMEOUT_SECONDS", 0.1)
    receiver.delay_seconds = 1
    started = time.monotonic()
    page = fake_client.post("/book", data=open_search(fake_client))
    assert time.monotonic() - started < 0.9
    assert "Booking confirmed" in page.text
    assert "No answer in time" in page.text


def test_values_are_never_inserted_as_html(fake_client: TestClient, receiver: Receiver) -> None:
    attack = "\"'><script>alert(1)</script>$dest"
    trip = {**TRIP, "dest": attack, "aff": attack, "subid": attack}
    search = fake_client.get("/search", params=trip)
    form = open_search(fake_client, trip)
    confirmation = fake_client.post("/book", data=form)
    for page in (search, confirmation):
        assert page.status_code == 200
        assert "<script" not in page.text
        assert html.escape(attack) in page.text
    assert (form["dest"], form["aff"], form["subid"]) == (attack, attack, attack)


def test_invalid_requests_save_nothing(fake_client: TestClient, receiver: Receiver) -> None:
    form = open_search(fake_client)
    without_key = {name: value for name, value in form.items() if name != "booking_key"}
    responses = [
        fake_client.get("/search"),
        fake_client.post("/book", data={**form, "adults": "0"}),
        fake_client.post("/book", data=without_key),
        fake_client.post("/book", content=b"\xff"),
    ]
    assert [response.status_code for response in responses] == [400] * 4
    assert sent(fake_client) == []
    assert receiver.requests == []
