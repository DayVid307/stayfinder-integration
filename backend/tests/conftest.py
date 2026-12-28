"""Fixtures for all tests. Fixtures for one area belong in a conftest.py in its folder."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.server
import app.settings
import fake_stayfinder.server
import fake_stayfinder.settings
from app.db import Database

REPO_ROOT = Path(__file__).parents[2]


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"  # async tests are marked with @pytest.mark.anyio


@pytest.fixture
def offers_file() -> Path:
    return REPO_ROOT / "config" / "offers.yaml"


@pytest.fixture
def app_settings(tmp_path: Path, offers_file: Path) -> app.settings.Settings:
    return app.settings.Settings.from_env(
        {
            "STAYFINDER_SECRET": "test-secret",
            "DATABASE_PATH": str(tmp_path / "app.db"),
            "OFFERS_FILE": str(offers_file),
        }
    )


@pytest.fixture
def fake_settings(tmp_path: Path) -> fake_stayfinder.settings.Settings:
    return fake_stayfinder.settings.Settings.from_env(
        {"FAKE_SECRET": "test-secret", "FAKE_DATABASE_PATH": str(tmp_path / "fake.db")}
    )


@pytest.fixture
def db(app_settings: app.settings.Settings) -> Database:
    database = Database(app_settings.database_path)
    database.create_schema()
    return database


@pytest.fixture
def frontend_dir(tmp_path: Path) -> Path:
    """Stand-in pages, so backend tests don't need the frontend build."""
    folder = tmp_path / "frontend"
    (folder / "assets").mkdir(parents=True)
    for name in ("index", "vendor", "admin"):
        (folder / f"{name}.html").write_text(f"{name} page")
    (folder / "assets" / "chat.js").write_text("// chat")
    return folder


@pytest.fixture
def product_app(app_settings: app.settings.Settings, frontend_dir: Path) -> FastAPI:
    return app.server.create_app(app_settings, frontend_dir=frontend_dir)


@pytest.fixture
def fake_app(fake_settings: fake_stayfinder.settings.Settings) -> FastAPI:
    return fake_stayfinder.server.create_app(fake_settings)


@pytest.fixture
def client(product_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(product_app) as test_client:
        yield test_client


@pytest.fixture
def fake_client(fake_app: FastAPI) -> Iterator[TestClient]:
    with TestClient(fake_app) as test_client:
        yield test_client
