import asyncio
import dataclasses
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.test_tools.routes

NOTIFICATIONS = "/api/test-tools/notifications"
VALUES = {"subid": "no-click", "order_id": "order-1", "amount": "412.50", "currency": "EUR"}

type SetAnswer = Callable[[Callable[[httpx.Request], httpx.Response]], None]


def replace_http(server: FastAPI, transport: httpx.AsyncBaseTransport) -> None:
    http = httpx.AsyncClient(transport=transport)
    server.state.services = dataclasses.replace(server.state.services, http=http)


@pytest.fixture
def connected(
    client: TestClient, fake_client: TestClient, product_app: FastAPI, fake_app: FastAPI
) -> TestClient:
    """Our app and the real fake, calling each other over HTTP without using ports."""
    replace_http(product_app, httpx.ASGITransport(fake_app))
    replace_http(fake_app, httpx.ASGITransport(product_app))
    return client


@pytest.fixture
def set_answer(client: TestClient, product_app: FastAPI) -> SetAnswer:
    """Replace StayFinder with a function."""
    return lambda answer: replace_http(product_app, httpx.MockTransport(answer))


def order_ids(client: TestClient) -> list[str]:
    rows = client.get("/api/admin/overview").json()["bookings"]["rows"]
    return [row["order_id"] for row in rows]


def test_send_list_and_resend(connected: TestClient) -> None:
    first = connected.post(NOTIFICATIONS, json=VALUES).json()
    assert (first["status_code"], first["amount"]) == (200, "412.50")
    second = connected.post(f"{NOTIFICATIONS}/{first['id']}/resend").json()
    assert (second["status_code"], second["resend_of"]) == (200, first["id"])

    assert connected.get(NOTIFICATIONS).json() == {"notifications": [second, first]}
    booking = connected.get("/api/admin/overview").json()["bookings"]["rows"][0]
    assert (booking["order_id"], booking["times_received"]) == ("order-1", 2)


def test_same_order_with_another_amount_is_a_conflict(connected: TestClient) -> None:
    connected.post(NOTIFICATIONS, json=VALUES)
    connected.post(NOTIFICATIONS, json={**VALUES, "amount": "500.00"})
    booking = connected.get("/api/admin/overview").json()["bookings"]["rows"][0]
    assert booking["amount"] == "412.50"
    assert booking["last_conflict"]["amount"] == "500.00"


@pytest.mark.parametrize(
    ("changes", "status"),
    [
        ({"sig": "wrong"}, 403),
        ({"sig": None}, 400),
        ({"amount": None}, 400),
        ({"amount": ""}, 200),
    ],
)
def test_values_arrive_as_sent(connected: TestClient, changes: dict[str, Any], status: int) -> None:
    entry = connected.post(NOTIFICATIONS, json={**VALUES, **changes}).json()
    assert entry["status_code"] == status
    assert {name: entry[name] for name in changes} == changes
    assert order_ids(connected) == (["order-1"] if status == 200 else [])


def test_refusals_are_passed_back(connected: TestClient) -> None:
    unknown = connected.post(f"{NOTIFICATIONS}/99/resend")
    assert (unknown.status_code, unknown.json()) == (404, {"detail": "No notification with this ID"})
    incomplete = connected.post(NOTIFICATIONS, json={"subid": "a"})
    assert incomplete.status_code == 422
    assert incomplete.json()["detail"][0]["loc"] == ["body", "order_id"]


def cannot_connect(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("refused")


def too_slow(request: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("slow")


@pytest.mark.parametrize(
    ("answer", "message"),
    [
        (cannot_connect, "can't be reached"),
        (too_slow, "in time. The notification may have been sent"),
        (lambda _: httpx.Response(500, json={}), "answered with an error"),
        (lambda _: httpx.Response(302, headers={"Location": "/"}), "answered with an error"),
        (lambda _: httpx.Response(200, text="<p>hello</p>"), "can't be read"),
    ],
)
def test_no_usable_answer(
    client: TestClient,
    set_answer: SetAnswer,
    caplog: pytest.LogCaptureFixture,
    answer: Callable[[httpx.Request], httpx.Response],
    message: str,
) -> None:
    set_answer(answer)
    response = client.post(NOTIFICATIONS, json={**VALUES, "sig": "secret-signature"})
    assert response.status_code == 502
    assert message in response.json()["detail"]
    assert "StayFinder control API" in caplog.text
    assert "secret-signature" not in caplog.text
    assert "412.50" not in caplog.text
    # Our own data doesn't depend on StayFinder.
    assert client.get("/api/admin/overview").status_code == 200


class Hanging(httpx.AsyncBaseTransport):
    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(60)
        raise AssertionError("The relay waited too long")


def test_whole_request_has_a_time_limit(
    client: TestClient, product_app: FastAPI, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(app.test_tools.routes, "TIMEOUT_SECONDS", 0.05)
    replace_http(product_app, Hanging())
    response = client.get(NOTIFICATIONS)
    assert (response.status_code, response.json()) == (502, {"detail": "StayFinder didn't answer in time"})
