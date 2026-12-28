"""SQLite access. Routes call `await db.read(fn)` or `await db.write(fn)`."""

import asyncio
import sqlite3
from collections.abc import Callable
from contextlib import closing
from pathlib import Path

LOCK_TIMEOUT_SECONDS = 5

SCHEMA = """
CREATE TABLE IF NOT EXISTS offers_shown (
    id              TEXT PRIMARY KEY,
    offer_id        TEXT NOT NULL,
    partner         TEXT NOT NULL,
    surface         TEXT NOT NULL CHECK (surface IN ('chat', 'site')),
    vendor_domain   TEXT,
    user_id         TEXT NOT NULL,
    conversation_id TEXT NOT NULL,
    details         TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS offers_shown_by_user
    ON offers_shown (offer_id, user_id, created_at);

CREATE TABLE IF NOT EXISTS clicks (
    id         TEXT PRIMARY KEY,
    shown_id   TEXT NOT NULL REFERENCES offers_shown (id),
    details    TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS clicks_by_shown ON clicks (shown_id);

CREATE TABLE IF NOT EXISTS bookings (
    id             INTEGER PRIMARY KEY,
    partner        TEXT NOT NULL,
    order_id       TEXT NOT NULL,
    subid          TEXT NOT NULL,
    click_id       TEXT REFERENCES clicks (id),
    amount         TEXT NOT NULL,
    currency       TEXT NOT NULL,
    received_at    TEXT NOT NULL,
    times_received INTEGER NOT NULL DEFAULT 1,
    last_conflict  TEXT,
    UNIQUE (partner, order_id)
);
CREATE INDEX IF NOT EXISTS bookings_by_click ON bookings (click_id);
"""


class Database:
    def __init__(self, path: Path) -> None:
        self._path = path

    def create_schema(self) -> None:
        self._path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as conn:
            # Lets reads continue during a write. SQLite remembers this in the file.
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(SCHEMA)

    async def read[T](self, work: Callable[[sqlite3.Connection], T]) -> T:
        """Run `work` in a worker thread. All its queries see the same moment in time."""
        return await asyncio.to_thread(self._transaction, "BEGIN", work)

    async def write[T](self, work: Callable[[sqlite3.Connection], T]) -> T:
        """Run `work` in a worker thread and commit. If it raises, nothing is saved."""
        # IMMEDIATE takes the write lock before `work` reads anything, so nobody can
        # change the data between its check and its insert. Other writers wait.
        return await asyncio.to_thread(self._transaction, "BEGIN IMMEDIATE", work)

    def _transaction[T](self, begin: str, work: Callable[[sqlite3.Connection], T]) -> T:
        # Closing a connection without COMMIT undoes its changes.
        with closing(self._connect()) as conn:
            conn.execute(begin)
            result = work(conn)
            conn.execute("COMMIT")
            return result

    def _connect(self) -> sqlite3.Connection:
        # autocommit=True stops Python from opening transactions by itself; we do it above.
        conn = sqlite3.connect(self._path, timeout=LOCK_TIMEOUT_SECONDS, autocommit=True)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        # A commit is on disk before we answer, so a confirmed booking can't be lost.
        conn.execute("PRAGMA synchronous = FULL")
        return conn
