"""The product app with a fixed date and the secret from the assignment."""

import sqlite3
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi import FastAPI

import app.server
from app.db import Database
from app.partners.stayfinder import StayFinder
from app.settings import Settings

type Rows = list[dict[str, object]]


@pytest.fixture
def stayfinder() -> StayFinder:
    return StayFinder(
        base_url="https://www.stayfinder.example",
        affiliate_id="AFF-7731",
        secret="sf_test_secret_123",
        now=lambda: datetime(2026, 12, 28, 0, 30, tzinfo=UTC),
    )


@pytest.fixture
def product_app(app_settings: Settings, frontend_dir: Path, stayfinder: StayFinder, db: Database) -> FastAPI:
    # "other" is a second partner, to check that partners' data stays apart.
    partners = {"stayfinder": stayfinder, "other": stayfinder}
    with sqlite3.connect(app_settings.database_path) as conn:
        conn.executescript("""
            INSERT INTO offers_shown VALUES
                ('shown-1', 'stayfinder-hotels', 'stayfinder', 'chat', NULL, 'u', 'c', '{}', 'now'),
                ('shown-2', 'other-hotels', 'other', 'chat', NULL, 'u', 'c', '{}', 'now');
            INSERT INTO clicks VALUES
                ('click-1', 'shown-1', '{}', 'now'),
                ('click-2', 'shown-2', '{}', 'now');
        """)
    conn.close()
    return app.server.create_app(app_settings, partners=partners, frontend_dir=frontend_dir)


@pytest.fixture
def rows(app_settings: Settings) -> Callable[[str], Rows]:
    """Run a query against the app's database."""

    def run(sql: str) -> Rows:
        conn = sqlite3.connect(app_settings.database_path)
        conn.row_factory = sqlite3.Row
        try:
            return [dict(row) for row in conn.execute(sql)]
        finally:
            conn.close()

    return run
