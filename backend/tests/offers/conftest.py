"""A made-up shoe offer with its own partner, to show the shared code isn't about hotels."""

import copy
from collections.abc import Callable, Iterator, Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
import yaml
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import clock
from app.offers import store
from app.offers.models import OffersConfig
from app.partners.base import Details, Notification, Partner
from app.server import create_app
from app.settings import Settings

NOW = datetime(2027, 3, 3, 12, 0, tzinfo=UTC)  # a Wednesday; the next Friday is March 5

SHOE_OFFER: dict[str, Any] = {
    "id": "shoes",
    "enabled": True,
    "partner": "shoeshop",
    "priority": 10,
    "details": {
        "model": {"type": "text", "required": True, "label": "Shoe Model"},
        "size": {"type": "number", "required": True, "label": "Size"},
        "pickup": {"type": "date", "required": True, "label": "Pickup day"},
    },
    "show_on": {
        "chat": {
            "enabled": True,
            "simple_sentence_match": [
                {
                    "sentence": "Trail shoes for the weekend",
                    "details": {"model": "Trail", "size": 42, "pickup": "next_weekend_start"},
                },
                {"sentence": "shoes", "details": {"size": 42}},
            ],
        },
        "sites": {
            "enabled": True,
            "must_have": ["model"],
            "vendors": [
                {
                    "domain": "shoes.example",
                    "gather_info_seconds": 15,
                    "fields": {"model": "m", "size": "s", "pickup": "p"},
                },
                {"domain": "boots.example", "gather_info_seconds": 60, "fields": {"model": "name"}},
            ],
        },
    },
    "card": {"title": "{model} shoes", "button": "See them"},
    "limits": {"share_of_users": 100, "max_per_user_per_day": 20},
}


class ShoeShop(Partner):
    detail_names = frozenset({"model", "size", "pickup"})

    def validate(self, details: Details) -> dict[str, str]:
        problems = {name: "missing" for name in self.detail_names - details.keys()}
        if "size" in details and details["size"] not in {"41", "42", "43"}:
            problems["size"] = "not a size we sell"
        if "pickup" in details and details["pickup"] < "2027-03-03":
            problems["pickup"] = "in the past"
        return problems

    def build_link(self, details: Details, subid: str) -> str:
        raise NotImplementedError

    def read_notification(self, query: Mapping[str, str]) -> Notification:
        raise NotImplementedError


class OffersFile:
    """An offers file that a test can edit while the app runs."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.offers = [copy.deepcopy(SHOE_OFFER)]
        self.save()

    @property
    def offer(self) -> dict[str, Any]:
        return self.offers[0]

    def add_offer(self, **changes: Any) -> dict[str, Any]:
        self.offers.append(copy.deepcopy(SHOE_OFFER) | changes)
        return self.offers[-1]

    def save(self) -> None:
        self.path.write_text(yaml.safe_dump({"offers": self.offers}, sort_keys=False))

    def config(self) -> OffersConfig:
        return OffersConfig.model_validate({"offers": self.offers})


class Timer:
    """Replaces the store's timer, so tests don't wait 10 seconds."""

    def __init__(self) -> None:
        self.seconds = 1000.0

    def __call__(self) -> float:
        return self.seconds


@pytest.fixture
def shoes(tmp_path: Path) -> OffersFile:
    return OffersFile(tmp_path / "shoes.yaml")


@pytest.fixture
def timer(monkeypatch: pytest.MonkeyPatch) -> Timer:
    timer = Timer()
    monkeypatch.setattr(store, "monotonic", timer)
    return timer


@pytest.fixture
def set_now(monkeypatch: pytest.MonkeyPatch) -> Callable[[datetime], None]:
    return lambda now: monkeypatch.setattr(clock, "utc_now", lambda: now)


@pytest.fixture
def shoe_app(
    app_settings: Settings,
    shoes: OffersFile,
    frontend_dir: Path,
    timer: Timer,
    set_now: Callable[[datetime], None],
) -> FastAPI:
    set_now(NOW)
    settings = Settings(**{**vars(app_settings), "offers_file": shoes.path})
    return create_app(settings, partners={"shoeshop": ShoeShop()}, frontend_dir=frontend_dir)


@pytest.fixture
def shoe_client(shoe_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(shoe_app) as client:
        yield client
