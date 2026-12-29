import asyncio
import sqlite3
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db import Database
from app.offers.limits import in_share

from .conftest import OffersFile, Timer

IDS = {"user_id": "user-1", "conversation_id": "talk-1"}
CHAT = {**IDS, "message": "shoes"}
SITE = {**IDS, "offer_id": "shoes", "domain": "shoes.example", "details": {"model": "Trail"}}


def ask(client: TestClient, **changes: str) -> Any:
    return client.post("/api/chat", json=CHAT | changes).json()["offer"]


def count_shown(conn: sqlite3.Connection) -> int:
    count: int = conn.execute("SELECT COUNT(*) FROM offers_shown").fetchone()[0]
    return count


def test_share_of_users(shoes: OffersFile) -> None:
    def users_at(share: int) -> set[int]:
        shoes.offer["limits"]["share_of_users"] = share
        offer = shoes.config().offers[0]
        return {number for number in range(2000) if in_share(offer, f"user-{number}")}

    assert users_at(0) == set()
    assert len(users_at(100)) == 2000
    assert 400 < len(users_at(25)) < 600
    assert users_at(25) == users_at(25)
    assert users_at(25) < users_at(50)  # a bigger share keeps everyone who had it


def test_each_offer_gets_a_different_share_of_users(shoes: OffersFile) -> None:
    shoes.offer["limits"]["share_of_users"] = 50
    shoes.add_offer(id="other")["limits"]["share_of_users"] = 50
    first, second = shoes.config().offers
    assert any(in_share(first, f"user-{n}") != in_share(second, f"user-{n}") for n in range(100))


def test_daily_limit_is_per_user_and_utc_day(
    shoes: OffersFile, shoe_client: TestClient, timer: Timer, set_now: Callable[[datetime], None]
) -> None:
    shoes.offer["limits"]["max_per_user_per_day"] = 1
    shoes.save()
    timer.seconds += 10

    set_now(datetime(2027, 3, 3, 23, 59, 59, tzinfo=UTC))
    assert ask(shoe_client)
    assert ask(shoe_client) is None
    assert ask(shoe_client, conversation_id="talk-2") is None
    assert ask(shoe_client, user_id="user-2")
    set_now(datetime(2027, 3, 4, tzinfo=UTC))
    assert ask(shoe_client)


def test_next_offer_is_used_when_the_first_is_limited(
    shoes: OffersFile, shoe_client: TestClient, timer: Timer
) -> None:
    shoes.offer["limits"]["max_per_user_per_day"] = 1
    shoes.add_offer(id="nobody", priority=9)["limits"]["share_of_users"] = 0
    shoes.add_offer(id="backup", priority=8)
    shoes.save()
    timer.seconds += 10
    assert [ask(shoe_client)["offer_id"] for _ in range(3)] == ["shoes", "backup", "backup"]


@pytest.mark.anyio
async def test_daily_limit_holds_for_simultaneous_chat_and_site_requests(
    shoes: OffersFile, shoe_app: FastAPI, db: Database, timer: Timer
) -> None:
    shoes.offer["limits"]["max_per_user_per_day"] = 5
    shoes.save()
    timer.seconds += 10
    transport = httpx.ASGITransport(shoe_app)
    async with (
        shoe_app.router.lifespan_context(shoe_app),
        httpx.AsyncClient(transport=transport, base_url="http://test") as client,
    ):
        await client.get("/api/site-rules")  # makes the app read the new limit before the rush
        requests = [("/api/chat", CHAT), ("/api/offers/site", SITE)] * 15
        responses = await asyncio.gather(*(client.post(path, json=body) for path, body in requests))

    assert [response.status_code for response in responses] == [200] * 30
    assert sum(response.json()["offer"] is not None for response in responses) == 5
    assert await db.read(count_shown) == 5
