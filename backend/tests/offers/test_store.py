import asyncio
import logging
import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.offers import store
from app.offers.config import OffersFileError
from app.offers.models import OffersConfig
from app.offers.store import OffersStore
from app.partners.base import Partner

from .conftest import OffersFile, ShoeShop, Timer

PARTNERS: dict[str, Partner] = {"shoeshop": ShoeShop()}

pytestmark = pytest.mark.anyio


def limit(config: OffersConfig) -> int:
    return config.offers[0].limits.max_per_user_per_day


async def test_edit_is_used_after_ten_seconds(shoes: OffersFile, timer: Timer) -> None:
    offers = OffersStore(shoes.path, PARTNERS)
    shoes.offer["limits"]["max_per_user_per_day"] = 7
    shoes.save()
    timer.seconds += 9.9
    assert limit(await offers.current()) == 20
    timer.seconds += 0.1
    assert limit(await offers.current()) == 7


@pytest.mark.parametrize(
    "damage",
    [
        lambda path: path.unlink(),
        lambda path: path.write_text(""),
        lambda path: path.write_text("offers: ["),
        lambda path: path.write_text("offers: 2027-02-30"),
        lambda path: path.write_text(path.read_text().replace("shoeshop", "nobody")),
    ],
    ids=["missing", "empty", "broken", "impossible date", "unknown partner"],
)
async def test_failed_refresh_keeps_last_good_rules_and_logs_once(
    shoes: OffersFile, timer: Timer, caplog: pytest.LogCaptureFixture, damage: Callable[[Path], object]
) -> None:
    caplog.set_level(logging.INFO)
    offers = OffersStore(shoes.path, PARTNERS)
    damage(shoes.path)
    for _ in range(5):
        timer.seconds += 10
        assert limit(await offers.current()) == 20
    assert [record.levelname for record in caplog.records] == ["ERROR"]

    shoes.offer["limits"]["max_per_user_per_day"] = 7
    shoes.save()
    timer.seconds += 10
    assert limit(await offers.current()) == 7
    assert caplog.messages[1:] == ["The offers file is valid again"]


async def test_a_different_problem_is_logged(
    shoes: OffersFile, timer: Timer, caplog: pytest.LogCaptureFixture
) -> None:
    offers = OffersStore(shoes.path, PARTNERS)
    for content in ("", "offers: ["):
        shoes.path.write_text(content)
        timer.seconds += 10
        await offers.current()
    assert len(caplog.records) == 2


async def test_unexpected_error_keeps_last_good_rules(
    shoes: OffersFile, timer: Timer, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    offers = OffersStore(shoes.path, PARTNERS)

    def crash(_: Path) -> OffersConfig:
        raise RuntimeError("surprise")

    monkeypatch.setattr(store, "load_offers_file", crash)
    timer.seconds += 10
    assert limit(await offers.current()) == 20
    assert "RuntimeError: surprise" in caplog.text


async def test_other_requests_do_not_wait_for_a_refresh(
    shoes: OffersFile, timer: Timer, monkeypatch: pytest.MonkeyPatch
) -> None:
    offers = OffersStore(shoes.path, PARTNERS)
    shoes.offer["limits"]["max_per_user_per_day"] = 7
    new_config = shoes.config()
    reading, finish = threading.Event(), threading.Event()
    reads = 0

    def slow_read(_: Path) -> OffersConfig:
        nonlocal reads
        reads += 1
        reading.set()
        finish.wait(5)
        return new_config

    monkeypatch.setattr(store, "load_offers_file", slow_read)
    timer.seconds += 10
    refreshing = asyncio.create_task(offers.current())
    try:
        assert await asyncio.to_thread(reading.wait, 5)
        assert limit(await offers.current()) == 20
        assert not refreshing.done()
    finally:
        finish.set()
    assert limit(await refreshing) == 7
    assert reads == 1


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (lambda o: o.update(partner="nobody"), "unknown partner 'nobody'"),
        (lambda o: o.update(partner="nobody", enabled=False), "unknown partner 'nobody'"),
        (
            lambda o: o["details"].update(color={"type": "text", "required": True, "label": "Color"}),
            "exactly these details: model, pickup, size",
        ),
        (lambda o: o["details"]["size"].update(required=False), "required: true for: size"),
    ],
    ids=["unknown partner", "unknown partner, disabled", "extra detail", "optional detail"],
)
async def test_file_must_fit_the_partner(
    shoes: OffersFile, change: Callable[[Any], object], message: str
) -> None:
    change(shoes.offer)
    shoes.save()
    with pytest.raises(OffersFileError, match=message):
        OffersStore(shoes.path, PARTNERS)


async def test_missing_detail_is_rejected(shoes: OffersFile) -> None:
    del shoes.offer["details"]["pickup"]
    del shoes.offer["show_on"]["chat"]["simple_sentence_match"][0]["details"]["pickup"]
    del shoes.offer["show_on"]["sites"]["vendors"][0]["fields"]["pickup"]
    shoes.save()
    with pytest.raises(OffersFileError, match="exactly these details: model, pickup, size"):
        OffersStore(shoes.path, PARTNERS)
