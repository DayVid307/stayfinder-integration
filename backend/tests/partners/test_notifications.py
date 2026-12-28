import asyncio
import hashlib
import hmac
import json
import logging
import sqlite3
from collections.abc import Callable
from urllib.parse import urlencode

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.settings import Settings

URL = "/partners/stayfinder/notification"
SECRET = "sf_test_secret_123"
ALL_BOOKINGS = "SELECT * FROM bookings ORDER BY id"

type Query = Callable[[str], list[dict[str, object]]]


def sign(subid: str, order_id: str, amount: str, currency: str) -> str:
    message = f"{subid}|{order_id}|{amount}|{currency}"
    return hmac.new(SECRET.encode(), message.encode(), hashlib.sha256).hexdigest()


def signed_url(
    subid: str = "click-1", order_id: str = "SF-1", amount: str = "412.50", currency: str = "EUR"
) -> str:
    values = {"subid": subid, "order_id": order_id, "amount": amount, "currency": currency}
    return f"{URL}?{urlencode({**values, 'sig': sign(**values)})}"


def app_logs(caplog: pytest.LogCaptureFixture, level: int) -> list[str]:
    records = [record for record in caplog.records if record.name.startswith("app.")]
    return [record.getMessage() for record in records if record.levelno == level]


def test_new_booking_is_linked_to_its_click(client: TestClient, rows: Query) -> None:
    assert client.get(signed_url()).status_code == 200
    [booking] = rows(ALL_BOOKINGS)
    assert booking["partner"] == "stayfinder"
    assert booking["order_id"] == "SF-1"
    assert booking["subid"] == booking["click_id"] == "click-1"
    assert (booking["amount"], booking["currency"]) == ("412.50", "EUR")
    assert booking["times_received"] == 1
    assert booking["last_conflict"] is None


@pytest.mark.parametrize("subid", ["unknown", "", "click-2"])  # click-2 went to another partner
def test_unknown_subid_is_saved_as_not_linked(
    client: TestClient, rows: Query, caplog: pytest.LogCaptureFixture, subid: str
) -> None:
    assert client.get(signed_url(subid=subid)).status_code == 200
    [booking] = rows(ALL_BOOKINGS)
    assert booking["subid"] == subid
    assert booking["click_id"] is None
    assert app_logs(caplog, logging.WARNING) == ["stayfinder booking 'SF-1': not linked"]


def test_same_values_again_raise_the_count(client: TestClient, rows: Query) -> None:
    for _ in range(3):
        assert client.get(signed_url()).status_code == 200
    [booking] = rows(ALL_BOOKINGS)
    assert booking["times_received"] == 3
    assert booking["last_conflict"] is None


def test_different_values_keep_the_first_and_record_the_latest_conflict(
    client: TestClient, rows: Query, caplog: pytest.LogCaptureFixture
) -> None:
    client.get(signed_url())
    [first] = rows(ALL_BOOKINGS)
    assert client.get(signed_url(subid="unknown", currency="USD")).status_code == 200
    assert client.get(signed_url(amount="412.5")).status_code == 200  # same number, different text

    [booking] = rows(ALL_BOOKINGS)
    conflict = json.loads(str(booking["last_conflict"]))
    assert conflict.pop("received_at") >= first["received_at"]
    assert conflict == {"subid": "click-1", "amount": "412.5", "currency": "EUR"}
    assert {**booking, "last_conflict": None} == first  # nothing else changed, including the count
    assert app_logs(caplog, logging.WARNING) == [
        "stayfinder booking 'SF-1': conflict, different subid, currency",
        "stayfinder booking 'SF-1': conflict, different amount",
    ]


def test_wrong_signature_saves_nothing_and_logs_no_secrets(
    client: TestClient, rows: Query, caplog: pytest.LogCaptureFixture
) -> None:
    query = {"subid": "click-1", "order_id": "SF-1\nfake log line", "amount": "1.00", "currency": "EUR"}
    response = client.get(f"{URL}?{urlencode({**query, 'sig': 'wrong-sig'})}")
    assert response.status_code == 403
    assert rows(ALL_BOOKINGS) == []

    [message] = app_logs(caplog, logging.WARNING)
    assert "wrong signature" in message
    assert "\n" not in message
    for hidden in (SECRET, sign(**query), "wrong-sig"):
        assert hidden not in message + response.text


@pytest.mark.parametrize(
    "url",
    [
        URL,
        f"{URL}?subid=click-1&order_id=SF-1&amount=412.50&currency=EUR",  # no sig
        signed_url(order_id=""),
        signed_url() + "&amount=1.00",  # repeated
    ],
)
def test_missing_empty_or_repeated_parameter(
    client: TestClient, rows: Query, caplog: pytest.LogCaptureFixture, url: str
) -> None:
    assert client.get(url).status_code == 400
    assert rows(ALL_BOOKINGS) == []
    assert len(app_logs(caplog, logging.WARNING)) == 1


def test_database_failure_replies_500_and_a_retry_succeeds(
    product_app: FastAPI, app_settings: Settings, rows: Query
) -> None:
    conn = sqlite3.connect(app_settings.database_path)
    conn.execute("CREATE TRIGGER fail BEFORE INSERT ON bookings BEGIN SELECT RAISE(ABORT, 'disk full'); END")
    with TestClient(product_app, raise_server_exceptions=False) as client:
        assert client.get(signed_url()).status_code == 500
        assert rows(ALL_BOOKINGS) == []
        conn.execute("DROP TRIGGER fail")
        assert client.get(signed_url()).status_code == 200
    conn.close()
    assert len(rows(ALL_BOOKINGS)) == 1


@pytest.mark.anyio
async def test_simultaneous_identical_notifications_create_one_booking(
    product_app: FastAPI, rows: Query
) -> None:
    urls = [signed_url(order_id=f"SF-{number}") for number in range(20)]
    transport = httpx.ASGITransport(app=product_app)
    async with (
        product_app.router.lifespan_context(product_app),
        httpx.AsyncClient(transport=transport, base_url="http://test") as client,
    ):
        responses = await asyncio.gather(*(client.get(url) for url in urls for _ in range(2)))

    assert {response.status_code for response in responses} == {200}
    assert [booking["times_received"] for booking in rows(ALL_BOOKINGS)] == [2] * 20


def test_values_are_url_decoded_once_and_saved_unchanged(client: TestClient, rows: Query) -> None:
    # The URL is written by hand and the signature comes from openssl; see test_stayfinder.py.
    sig = "bfd5f044e283619b9362d81c54ff7dec29d14d3a160ef5ad6fdc6e8051bfb388"
    query = f"subid=S%C3%A3o%2BPaulo+%26%20co&order_id=SF+10%2F02&amount=412.50&currency=EUR&sig={sig}"
    assert client.get(f"{URL}?{query}").status_code == 200
    [booking] = rows(ALL_BOOKINGS)
    assert (booking["subid"], booking["order_id"]) == ("São+Paulo & co", "SF 10/02")


@pytest.mark.parametrize("amount", ["0412.500", "-5", " 1e3 ", "", "a|b"])
def test_unusual_signed_amount_is_saved_as_received(client: TestClient, rows: Query, amount: str) -> None:
    assert client.get(signed_url(amount=amount)).status_code == 200
    assert [booking["amount"] for booking in rows(ALL_BOOKINGS)] == [amount]


def test_one_click_can_have_several_bookings(client: TestClient, rows: Query) -> None:
    client.get(signed_url(order_id="SF-1"))
    client.get(signed_url(order_id="SF-2"))
    assert [booking["click_id"] for booking in rows(ALL_BOOKINGS)] == ["click-1", "click-1"]


def test_unknown_partner(client: TestClient) -> None:
    assert client.get(signed_url().replace("stayfinder", "nobody")).status_code == 404
