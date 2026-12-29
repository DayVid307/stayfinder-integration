import json
import re
import sqlite3
from collections.abc import Callable
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import Response

import app.offers
from app.offers.config import OffersFileError
from app.offers.routes import NO_OFFER_REPLY, OFFER_REPLY, UNKNOWN_SENTENCE_REPLY
from app.server import create_app
from app.settings import Settings

from .conftest import OffersFile, Timer

IDS = {"user_id": "user-1", "conversation_id": "talk-1"}
CHAT = {**IDS, "message": "shoes"}
SITE = {
    **IDS,
    "offer_id": "shoes",
    "domain": "shoes.example",
    "details": {"model": " Trail ", "size": "42", "pickup": "2027-03-09"},
}


def values(card: Any) -> dict[str, str | None]:
    return {detail["name"]: detail["value"] for detail in card["details"]}


def post_text(client: TestClient, path: str, text: str) -> Response:
    """json.dumps() keeps half an emoji as text, which the client's own json= can't send."""
    response: Response = client.post(path, content=text, headers={"Content-Type": "application/json"})
    return response


def shown_rows(settings: Settings) -> list[dict[str, Any]]:
    with sqlite3.connect(settings.database_path) as conn:
        conn.row_factory = sqlite3.Row
        return [dict(row) for row in conn.execute("SELECT * FROM offers_shown ORDER BY rowid")]


# The offers file we ship.


def test_complete_hotel_sentence(client: TestClient) -> None:
    message = "hotel in Rome next weekend for 2"
    card = client.post("/api/chat", json={**IDS, "message": message}).json()["offer"]
    assert card["title"] == "Hotels in Rome"
    assert card["button"] == "Compare on StayFinder"
    details = values(card)
    assert details["dest"] == "Rome"
    assert details["adults"] == "2"
    assert details["checkin"] and details["checkout"]
    checkin, checkout = date.fromisoformat(details["checkin"]), date.fromisoformat(details["checkout"])
    assert checkin.weekday() == 4
    assert (checkout - checkin).days == 2


def test_incomplete_hotel_sentence(client: TestClient) -> None:
    card = client.post("/api/chat", json={**IDS, "message": "hotel in Rome"}).json()["offer"]
    assert values(card) == {"dest": "Rome", "checkin": None, "checkout": None, "adults": None}


# The shoe offer.


def test_chat_card_and_saved_row(shoe_client: TestClient, app_settings: Settings) -> None:
    response = shoe_client.post("/api/chat", json={**IDS, "message": "trail shoes for the weekend"})
    body = response.json()
    assert body == {
        "reply": OFFER_REPLY,
        "offer": {
            "shown_id": body["offer"]["shown_id"],
            "offer_id": "shoes",
            "title": "Trail shoes",
            "button": "See them",
            "details": [
                {"name": "model", "label": "Shoe Model", "type": "text", "required": True, "value": "Trail"},
                {"name": "size", "label": "Size", "type": "number", "required": True, "value": "42"},
                {
                    "name": "pickup",
                    "label": "Pickup day",
                    "type": "date",
                    "required": True,
                    "value": "2027-03-05",
                },
            ],
        },
    }
    [row] = shown_rows(app_settings)
    assert json.loads(row.pop("details")) == {"model": "Trail", "size": "42", "pickup": "2027-03-05"}
    assert row == {
        "id": body["offer"]["shown_id"],
        "offer_id": "shoes",
        "partner": "shoeshop",
        "surface": "chat",
        "vendor_domain": None,
        "user_id": "user-1",
        "conversation_id": "talk-1",
        "created_at": "2027-03-03T12:00:00.000000Z",
    }


def test_title_without_a_value(shoe_client: TestClient) -> None:
    card = shoe_client.post("/api/chat", json=CHAT).json()["offer"]
    assert card["title"] == "your shoe model shoes"
    assert values(card) == {"model": None, "size": "42", "pickup": None}


def test_past_prepared_date_is_asked_for(
    shoe_client: TestClient, set_now: Callable[[datetime], None]
) -> None:
    set_now(datetime(2026, 1, 1, tzinfo=UTC))  # so the weekend is in the partner's past
    body = {**IDS, "message": "trail shoes for the weekend"}
    card = shoe_client.post("/api/chat", json=body).json()["offer"]
    assert values(card) == {"model": "Trail", "size": "42", "pickup": None}


def test_unlisted_sentence(shoe_client: TestClient, app_settings: Settings) -> None:
    response = shoe_client.post("/api/chat", json={**IDS, "message": "what's the weather?"})
    assert response.json() == {"reply": UNKNOWN_SENTENCE_REPLY, "offer": None}
    assert shown_rows(app_settings) == []


def test_suggestions_have_no_duplicates(shoes: OffersFile, shoe_client: TestClient, timer: Timer) -> None:
    shoes.add_offer(id="second")
    shoes.save()
    timer.seconds += 10
    assert shoe_client.get("/api/chat/suggestions").json() == {
        "sentences": ["Trail shoes for the weekend", "shoes"]
    }


def test_site_rules(shoe_client: TestClient) -> None:
    assert shoe_client.get("/api/site-rules").json() == {
        "offers": [
            {
                "offer_id": "shoes",
                "priority": 10,
                "must_have": ["model"],
                "vendors": [
                    {
                        "domain": "shoes.example",
                        "gather_info_seconds": 15,
                        "fields": {"model": "m", "size": "s", "pickup": "p"},
                    },
                    {"domain": "boots.example", "gather_info_seconds": 60, "fields": {"model": "name"}},
                ],
            }
        ]
    }


def test_site_offer(shoe_client: TestClient, app_settings: Settings) -> None:
    card = shoe_client.post("/api/offers/site", json=SITE).json()["offer"]
    assert card["title"] == "Trail shoes"
    assert values(card) == {"model": "Trail", "size": "42", "pickup": "2027-03-09"}
    [row] = shown_rows(app_settings)
    assert (row["surface"], row["vendor_domain"]) == ("site", "shoes.example")


def test_details_from_another_listed_site_are_kept(shoe_client: TestClient, app_settings: Settings) -> None:
    # Boots started the timer. Its own addresses have no size, so shoes.example gave that.
    details = {"model": "Trail", "size": "42"}
    body = {**SITE, "domain": "boots.example", "details": details}
    card = shoe_client.post("/api/offers/site", json=body).json()["offer"]
    assert values(card) == {**details, "pickup": None}
    assert shown_rows(app_settings)[0]["vendor_domain"] == "boots.example"


def test_unusable_site_details_are_asked_for_and_not_saved(
    shoe_client: TestClient, app_settings: Settings
) -> None:
    details = {"model": "Trail", "size": "99", "pickup": "2020-01-01", "unknown": "x"}
    card = shoe_client.post("/api/offers/site", json={**SITE, "details": details}).json()["offer"]
    assert values(card) == {"model": "Trail", "size": None, "pickup": None}
    assert json.loads(shown_rows(app_settings)[0]["details"]) == {"model": "Trail"}


@pytest.mark.parametrize(
    "details",
    [
        {},
        {"model": "Trail"},
        {"model": "  ", "size": "42"},
        {"model": "Trail", "size": "99"},  # the partner refuses this size
    ],
    ids=["nothing", "one missing", "one blank", "one unusable"],
)
def test_site_offer_without_a_must_have_detail(
    shoes: OffersFile, shoe_client: TestClient, app_settings: Settings, timer: Timer, details: dict[str, str]
) -> None:
    sites = shoes.offer["show_on"]["sites"]
    sites["must_have"] = ["model", "size"]
    sites["vendors"] = sites["vendors"][:1]  # the other one has no size in its addresses
    shoes.save()
    timer.seconds += 10
    response = shoe_client.post("/api/offers/site", json={**SITE, "details": details})
    assert (response.status_code, response.json()) == (200, {"offer": None})
    assert shown_rows(app_settings) == []
    # Chat asks for them instead.
    assert shoe_client.post("/api/chat", json=CHAT).json()["offer"]


def test_limits_apply_to_every_site_offer(shoes: OffersFile, shoe_client: TestClient, timer: Timer) -> None:
    shoes.offer["limits"]["max_per_user_per_day"] = 1
    shoes.save()
    timer.seconds += 10
    first, second = SITE | {"details": {"model": "Trail"}}, SITE | {"details": {"model": "Road"}}
    assert shoe_client.post("/api/offers/site", json=first).json()["offer"]
    assert shoe_client.post("/api/offers/site", json=second).json() == {"offer": None}


def test_hotel_search_with_only_a_city(client: TestClient) -> None:
    body = {**IDS, "offer_id": "stayfinder-hotels", "domain": "staybook.example"}
    card = client.post("/api/offers/site", json={**body, "details": {"dest": "Rome"}}).json()["offer"]
    assert values(card) == {"dest": "Rome", "checkin": None, "checkout": None, "adults": None}


def test_hotel_dates_in_the_wrong_order(client: TestClient) -> None:
    details = {"dest": "Rome", "checkin": "2100-01-08", "checkout": "2100-01-05", "adults": "2"}
    body = {**IDS, "offer_id": "stayfinder-hotels", "domain": "staybook.example", "details": details}
    card = client.post("/api/offers/site", json=body).json()["offer"]
    assert values(card) == {**details, "checkout": None}


def test_site_text_is_not_treated_as_a_date_name_or_a_placeholder(shoe_client: TestClient) -> None:
    details = {"model": "{size} next_weekend_start", "size": "42"}
    card = shoe_client.post("/api/offers/site", json={**SITE, "details": details}).json()["offer"]
    assert card["title"] == "{size} next_weekend_start shoes"


@pytest.mark.parametrize("change", [{"offer_id": "other"}, {"domain": "notshoes.example"}])
def test_site_offer_that_does_not_match(
    shoe_client: TestClient, app_settings: Settings, change: dict[str, str]
) -> None:
    response = shoe_client.post("/api/offers/site", json=SITE | change)
    assert (response.status_code, response.json()) == (200, {"offer": None})
    assert shown_rows(app_settings) == []


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/chat", CHAT | {"user_id": ""}),
        ("/api/chat", CHAT | {"user_id": "u" * 129}),
        ("/api/chat", CHAT | {"conversation_id": "c" * 129}),
        ("/api/chat", CHAT | {"message": "m" * 2001}),
        ("/api/chat", CHAT | {"message": ["\ud800"]}),
        ("/api/chat", {"message": "\ud800"}),
        ("/api/offers/site", SITE | {"offer_id": "o" * 101}),
        ("/api/offers/site", SITE | {"domain": "d" * 254}),
        ("/api/offers/site", SITE | {"details": {"model": "v" * 201}}),
        ("/api/offers/site", SITE | {"details": {"n" * 101: "v"}}),
        ("/api/offers/site", SITE | {"details": {str(n): "v" for n in range(21)}}),
        ("/api/offers/site", SITE | {"details": {"size": 42}}),
    ],
)
def test_unusable_requests_are_refused(shoe_client: TestClient, path: str, body: object) -> None:
    response = post_text(shoe_client, path, json.dumps(body))
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] != ["body"]  # refused for a field, not for the format


def test_body_that_is_not_json_is_refused(shoe_client: TestClient) -> None:
    assert shoe_client.post("/api/chat", content=b"hello").status_code == 422


def test_half_an_emoji_is_replaced(shoe_client: TestClient) -> None:
    body = SITE | {"details": {"model": "Trail \ud83d", "\ud83d": "x"}}
    response = post_text(shoe_client, "/api/offers/site", json.dumps(body))
    assert response.json()["offer"]["title"] == "Trail ? shoes"


# Edits to the file while the app runs.


def disable_offer(offer: Any) -> None:
    offer["enabled"] = False


def disable_chat(offer: Any) -> None:
    offer["show_on"]["chat"]["enabled"] = False


def disable_sites(offer: Any) -> None:
    offer["show_on"]["sites"]["enabled"] = False


@pytest.mark.parametrize(
    ("disable", "chat_works", "sites_work"),
    [(disable_offer, False, False), (disable_chat, False, True), (disable_sites, True, False)],
)
def test_disabling_without_a_restart(
    shoes: OffersFile,
    shoe_client: TestClient,
    timer: Timer,
    disable: Callable[[Any], None],
    chat_works: bool,
    sites_work: bool,
) -> None:
    disable(shoes.offer)
    shoes.save()
    timer.seconds += 10
    chat = shoe_client.post("/api/chat", json=CHAT).json()
    assert bool(chat["offer"]) == chat_works
    assert chat["reply"] == (OFFER_REPLY if chat_works else UNKNOWN_SENTENCE_REPLY)
    assert bool(shoe_client.get("/api/chat/suggestions").json()["sentences"]) == chat_works
    assert bool(shoe_client.post("/api/offers/site", json=SITE).json()["offer"]) == sites_work
    assert bool(shoe_client.get("/api/site-rules").json()["offers"]) == sites_work


@pytest.mark.parametrize("limit", ["share_of_users", "max_per_user_per_day"])
def test_changing_limits_without_a_restart(
    shoes: OffersFile, shoe_client: TestClient, timer: Timer, limit: str
) -> None:
    assert shoe_client.post("/api/chat", json=CHAT).json()["offer"]
    shoes.offer["limits"][limit] = 0
    shoes.save()
    timer.seconds += 10
    assert shoe_client.post("/api/chat", json=CHAT).json() == {"reply": NO_OFFER_REPLY, "offer": None}
    assert shoe_client.post("/api/offers/site", json=SITE).json() == {"offer": None}


def test_breaking_the_file_keeps_offers_working(
    shoes: OffersFile, shoe_client: TestClient, timer: Timer
) -> None:
    shoes.path.write_text("offers: [")
    timer.seconds += 10
    assert shoe_client.post("/api/chat", json=CHAT).json()["offer"]


def test_app_is_not_created_with_an_invalid_file(shoes: OffersFile, app_settings: Settings) -> None:
    settings = Settings(**{**vars(app_settings), "offers_file": shoes.path})
    with pytest.raises(OffersFileError, match="unknown partner 'shoeshop'"):  # only the tests have it
        create_app(settings)


def test_shared_offer_code_names_no_partner_or_detail() -> None:
    files = list(Path(app.offers.__path__[0]).glob("*.py"))
    assert files
    words = re.compile(r"stayfinder|hotel|\bdest\b|\bcheckin\b|\bcheckout\b|\badults\b", re.IGNORECASE)
    assert [file.name for file in files if words.search(file.read_text())] == []
