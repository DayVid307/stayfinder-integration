"""Settings for the fake partner. Kept apart from our app's, as a real partner's would be."""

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
    notification_url: str
    secret: str = field(repr=False)
    database_path: Path

    @classmethod
    def from_env(cls, env: Mapping[str, str] = os.environ) -> "Settings":
        # An empty variable counts as not set.
        secret = env.get("FAKE_SECRET")
        if not secret:
            raise SettingsError("FAKE_SECRET must be set")
        port = env.get("FAKE_PORT") or "4000"
        if not port.isdecimal():
            raise SettingsError("FAKE_PORT must be a number")

        return cls(
            host=env.get("HOST") or "127.0.0.1",
            port=int(port),
            notification_url=env.get("FAKE_NOTIFICATION_URL")
            or "http://localhost:3000/partners/stayfinder/notification",
            secret=secret,
            database_path=Path(env.get("FAKE_DATABASE_PATH") or "data/fake_stayfinder.db"),
        )
