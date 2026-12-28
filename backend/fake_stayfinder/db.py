"""The fake partner's own storage. A deliberate copy of app/db.py: the two sides share no code."""

import asyncio
import sqlite3
from collections.abc import Callable
from contextlib import closing
from pathlib import Path

LOCK_TIMEOUT_SECONDS = 5

# T04 adds the tables for orders and sent notifications.
SCHEMA = ""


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
        # A commit is on disk before we answer, so a confirmed order can't be lost.
        conn.execute("PRAGMA synchronous = FULL")
        return conn
