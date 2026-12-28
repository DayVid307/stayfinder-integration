"""Signatures and the control API."""

import logging
from typing import Any
from urllib.parse import parse_qsl, urlsplit

import pytest
from fastapi.testclient import TestClient

from fake_stayfinder.notifications import sign
from tests.fake_stayfinder.conftest import Receiver

CUSTOM = {"subid": "click-1", "order_id": "SF-1001", "amount": "412.50", "currency": "EUR"}


def received(receiver: Receiver) -> dict[str, str]:
    """The last request's values, decoded by the standard library."""
    return dict(parse_qsl(urlsplit(receiver.requests[-1]).query, keep_blank_values=True))


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        # Made with: printf '%s' '<values>' | openssl dgst -sha256 -hmac sf_test_secret_123
        (
            ("click-1", "SF-1001", "412.50", "EUR"),
            "e766e77ff959039ccde93040db27c4826298657823622196d6cf7bd25170b9c5",
        ),
        (
            ("a+b c&d", "São 1/2", "412.50", "EUR"),
            "10c8ef22a21a324aa582a1286fa14fe791cc281cd3e7636068a128690d6601c5",
        ),
    ],
)
def test_signature_matches_openssl(values: tuple[str, str, str, str], expected: str) -> None:
    assert sign("sf_test_secret_123", *values) == expected


def test_special_characters_arrive_as_signed(fake_client: TestClient, receiver: Receiver) -> None:
    values = {**CUSTOM, "subid": "a+b c&d", "order_id": "São 1/2"}
    fake_client.post("/api/notifications", json=values)
    assert received(receiver) == {
        **values,
        "sig": "10c8ef22a21a324aa582a1286fa14fe791cc281cd3e7636068a128690d6601c5",
    }


@pytest.mark.parametrize(
    "change",
    [
        {"amount": ""},
        {"amount": "+1,5e3 %20"},
        {"order_id": ""},
        {"subid": "x" * 100},  # custom values are not cut
        {"sig": "wrong"},
        {"sig": ""},
    ],
)
def test_custom_values_are_sent_as_typed(
    fake_client: TestClient, receiver: Receiver, change: dict[str, str]
) -> None:
    values = {**CUSTOM, **change}
    entry = fake_client.post("/api/notifications", json=values).json()
    signature = values.get("sig", sign("sf_test_secret_123", *list(values.values())[:4]))
    assert received(receiver) == {**values, "sig": signature}
    assert {name: entry[name] for name in values} == values


@pytest.mark.parametrize("name", ["subid", "order_id", "amount", "currency", "sig"])
def test_null_leaves_the_parameter_out(fake_client: TestClient, receiver: Receiver, name: str) -> None:
    entry = fake_client.post("/api/notifications", json={**CUSTOM, name: None}).json()
    assert entry[name] is None
    assert received(receiver).keys() == {"subid", "order_id", "amount", "currency", "sig"} - {name}


def test_entry_and_resend(fake_client: TestClient, receiver: Receiver) -> None:
    receiver.status = 403
    first = fake_client.post("/api/notifications", json={**CUSTOM, "sig": "wrong"}).json()
    receiver.status = 200
    second = fake_client.post("/api/notifications/1/resend").json()

    assert first == {
        **CUSTOM,
        "id": 1,
        "resend_of": None,
        "sig": "wrong",
        "target": receiver.url,
        "created_at": first["created_at"],
        "status_code": 403,
        "response_body": "<b>reply</b>",
        "error": None,
    }
    assert second == {
        **first,
        "id": 2,
        "resend_of": 1,
        "created_at": second["created_at"],
        "status_code": 200,
    }
    assert receiver.requests[0] == receiver.requests[1]
    assert fake_client.get("/api/notifications").json() == {"notifications": [second, first]}


def test_resend_of_unknown_notification(fake_client: TestClient) -> None:
    assert fake_client.post("/api/notifications/7/resend").status_code == 404


@pytest.mark.parametrize(
    "body", [{}, {**CUSTOM, "amount": 412.5}, {**CUSTOM, "ammount": "1"}, {"subid": "only"}]
)
def test_mistakes_in_the_request_are_rejected(
    fake_client: TestClient, receiver: Receiver, body: dict[str, Any]
) -> None:
    assert fake_client.post("/api/notifications", json=body).status_code == 422
    assert receiver.requests == []


def test_values_too_long_for_a_url(fake_client: TestClient) -> None:
    entry = fake_client.post("/api/notifications", json={**CUSTOM, "amount": "9" * 70_000}).json()
    assert entry["status_code"] is None
    assert "too long" in entry["error"]


def test_failed_send_does_not_log_the_signature(
    fake_client: TestClient, receiver: Receiver, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG, logger="fake_stayfinder")
    receiver.status = 403
    entry = fake_client.post("/api/notifications", json=CUSTOM).json()
    fake_client.post("/api/notifications", json={**CUSTOM, "amount": "9" * 70_000})
    ours = [record.getMessage() for record in caplog.records if record.name.startswith("fake_stayfinder")]
    assert len(ours) == 2
    assert not any(entry["sig"] in message or receiver.url in message for message in ours)
