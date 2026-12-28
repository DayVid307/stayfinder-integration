import json
import logging
import sqlite3
from collections.abc import Callable
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.settings import Settings

VALID = "dest=Rome&checkin=2027-01-08&checkout=2027-01-10&adults=2"
NEW_CLICKS = "SELECT * FROM clicks WHERE id NOT IN ('click-1', 'click-2')"

type Query = Callable[[str], list[dict[str, object]]]


def test_click_is_saved_and_redirected(client: TestClient, rows: Query) -> None:
    query = VALID.replace("Rome", "S%C3%A3o+Paulo")
    response = client.get(f"/go/shown-1?{query}", follow_redirects=False)

    [click] = rows(NEW_CLICKS)
    assert response.status_code == 302
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["location"] == (
        "https://www.stayfinder.example/search?dest=S%C3%A3o%20Paulo"
        f"&checkin=2027-01-08&checkout=2027-01-10&adults=2&aff=AFF-7731&subid={click['id']}"
    )
    assert click["shown_id"] == "shown-1"
    assert json.loads(str(click["details"])) == {
        "dest": "São Paulo",
        "checkin": "2027-01-08",
        "checkout": "2027-01-10",
        "adults": "2",
    }


def test_each_click_on_a_card_gets_its_own_id(client: TestClient, rows: Query) -> None:
    links = [client.get(f"/go/shown-1?{VALID}", follow_redirects=False).headers["location"] for _ in range(2)]
    subids = {parse_qs(urlsplit(link).query)["subid"][0] for link in links}
    assert len(subids) == 2
    assert {click["id"] for click in rows(NEW_CLICKS)} == subids


@pytest.mark.parametrize(
    ("path", "reason"),
    [
        (f"/go/unknown?{VALID}", "This offer is not known"),
        ("/go/shown-1", "City is missing"),
        (f"/go/shown-1?{VALID}&dest=Paris", "sent twice"),
        (f"/go/shown-1?{VALID}&%3Cscript%3E=1", "not known"),
        (f"/go/shown-1?{VALID.replace('Rome', 'x' * 5000)}", "City is too long"),
        (f"/go/shown-1?{VALID.replace('2027-01-10', '2027-01-08')}", "Check-out must be after"),
    ],
)
def test_invalid_click_saves_nothing(
    client: TestClient, rows: Query, caplog: pytest.LogCaptureFixture, path: str, reason: str
) -> None:
    response = client.get(path, follow_redirects=False)
    assert response.status_code == 400
    assert response.headers["content-type"].startswith("text/html")
    assert reason in response.text
    assert "script" not in response.text
    assert rows(NEW_CLICKS) == []
    [record] = [record for record in caplog.records if record.name.startswith("app.")]
    assert record.levelno == logging.WARNING
    assert reason in record.getMessage()


def test_failed_save_does_not_redirect(product_app: FastAPI, app_settings: Settings) -> None:
    with TestClient(product_app, raise_server_exceptions=False) as client:
        conn = sqlite3.connect(app_settings.database_path)
        conn.execute(
            "CREATE TRIGGER fail BEFORE INSERT ON clicks BEGIN SELECT RAISE(ABORT, 'disk full'); END"
        )
        conn.close()
        response = client.get(f"/go/shown-1?{VALID}", follow_redirects=False)
    assert response.status_code == 500
    assert "location" not in response.headers
