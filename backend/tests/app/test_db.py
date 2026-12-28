import asyncio
import sqlite3

import pytest

from app.db import Database
from app.settings import Settings

INSERT_BOOKING = """
    INSERT INTO bookings (partner, order_id, subid, amount, currency, received_at)
    VALUES ('stayfinder', ?, 'sub', '412.50', 'EUR', '2026-12-28T00:00:00.000000Z')
"""


def count_bookings(conn: sqlite3.Connection) -> int:
    count: int = conn.execute("SELECT COUNT(*) FROM bookings").fetchone()[0]
    return count


@pytest.mark.anyio
async def test_simultaneous_writes_check_then_insert_safely(db: Database) -> None:
    limit = 20

    def insert_below_limit(conn: sqlite3.Connection) -> bool:
        count = count_bookings(conn)
        if count >= limit:
            return False
        conn.execute(INSERT_BOOKING, (f"order-{count}",))
        return True

    results = await asyncio.gather(*(db.write(insert_below_limit) for _ in range(50)))

    assert results.count(True) == limit
    assert await db.read(count_bookings) == limit


@pytest.mark.anyio
async def test_failed_write_saves_nothing(db: Database) -> None:
    def insert_then_fail(conn: sqlite3.Connection) -> None:
        conn.execute(INSERT_BOOKING, ("order-1",))
        raise RuntimeError("boom")

    with pytest.raises(RuntimeError):
        await db.write(insert_then_fail)
    assert await db.read(count_bookings) == 0


@pytest.mark.anyio
async def test_order_id_is_unique_per_partner(db: Database) -> None:
    await db.write(lambda conn: conn.execute(INSERT_BOOKING, ("order-1",)).rowcount)
    with pytest.raises(sqlite3.IntegrityError):
        await db.write(lambda conn: conn.execute(INSERT_BOOKING, ("order-1",)).rowcount)


@pytest.mark.anyio
async def test_click_needs_a_shown_offer(db: Database) -> None:
    with pytest.raises(sqlite3.IntegrityError):
        await db.write(
            lambda conn: conn.execute("INSERT INTO clicks VALUES ('c1', 'missing', '{}', 'now')").rowcount
        )


@pytest.mark.anyio
async def test_data_survives_reopening(db: Database, app_settings: Settings) -> None:
    await db.write(lambda conn: conn.execute(INSERT_BOOKING, ("order-1",)).rowcount)
    reopened = Database(app_settings.database_path)
    reopened.create_schema()
    assert await reopened.read(count_bookings) == 1
