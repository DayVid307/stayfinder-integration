"""Technical settings, read from environment variables. Offer rules live in config/offers.yaml."""

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path


class SettingsError(Exception):
    """A setting is missing or unusable. The message is safe to show."""


@dataclass(frozen=True)
class Settings:
    host: str
    port: int
    stayfinder_base_url: str
    stayfinder_control_url: str
    stayfinder_affiliate_id: str
    stayfinder_secret: str = field(repr=False)
    database_path: Path
    offers_file: Path

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> "Settings":
        # An empty variable counts as not set.
        secret = env.get("STAYFINDER_SECRET")
        if not secret:
            raise SettingsError("STAYFINDER_SECRET must be set")
        port = env.get("APP_PORT") or "3000"
        if not port.isdecimal():
            raise SettingsError("APP_PORT must be a number")

        return cls(
            host=env.get("HOST") or "127.0.0.1",
            port=int(port),
            stayfinder_base_url=env.get("STAYFINDER_BASE_URL") or "http://localhost:4000",
            stayfinder_control_url=env.get("STAYFINDER_CONTROL_URL") or "http://localhost:4000",
            stayfinder_affiliate_id=env.get("STAYFINDER_AFFILIATE_ID") or "AFF-7731",
            stayfinder_secret=secret,
            database_path=Path(env.get("DATABASE_PATH") or "data/app.db"),
            offers_file=Path(env.get("OFFERS_FILE") or "config/offers.yaml"),
        )
