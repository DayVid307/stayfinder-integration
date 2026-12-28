"""The numbers and rows on the admin page. Every function reads; none changes anything."""

import json
import sqlite3
from typing import Any

MAX_ROWS = 100

# The inner query gives each shown offer one row, however many clicks and bookings it has.
# So an offer clicked twice counts as one offer clicked. A booking has one click and a click
# has one offer, so each booking also counts once.
PERFORMANCE = """
WITH per_offer AS (
    SELECT offers_shown.surface,
           COUNT(DISTINCT clicks.id) AS clicks,
           COUNT(bookings.id) AS bookings
    FROM offers_shown
    LEFT JOIN clicks ON clicks.shown_id = offers_shown.id
    LEFT JOIN bookings ON bookings.click_id = clicks.id
    GROUP BY offers_shown.id
)
SELECT COUNT(*) AS shown,
       COUNT(*) FILTER (WHERE clicks > 0) AS clicked,
       COALESCE(SUM(bookings), 0) AS bookings,
       COUNT(*) FILTER (WHERE bookings > 0) AS booked
FROM per_offer WHERE surface = ?
"""

# A click and the offer it came from. Clicks and bookings both use these columns.
CLICK_COLUMNS = """
    clicks.id AS click_id, clicks.created_at AS clicked_at, clicks.details AS click_details,
    offers_shown.id AS shown_id, offers_shown.offer_id, offers_shown.partner AS offer_partner,
    offers_shown.surface, offers_shown.vendor_domain, offers_shown.user_id,
    offers_shown.details AS shown_details, offers_shown.created_at AS shown_at
"""


def read_overview(conn: sqlite3.Connection) -> dict[str, Any]:
    return {
        "performance": {
            "chat": _performance(conn, "chat"),
            "site": _performance(conn, "site"),
            "unlinked_bookings": _count(conn, "SELECT COUNT(*) FROM bookings WHERE click_id IS NULL"),
        },
        "clicks": {
            "total": _count(conn, "SELECT COUNT(*) FROM clicks"),
            "rows": _newest_clicks(conn),
        },
        "bookings": {
            "total": _count(conn, "SELECT COUNT(*) FROM bookings"),
            "repeated": _count(conn, "SELECT COUNT(*) FROM bookings WHERE times_received > 1"),
            "conflicts": _count(conn, "SELECT COUNT(*) FROM bookings WHERE last_conflict IS NOT NULL"),
            "rows": _newest_bookings(conn),
        },
    }


def _performance(conn: sqlite3.Connection, surface: str) -> dict[str, Any]:
    row = conn.execute(PERFORMANCE, (surface,)).fetchone()
    return {
        "shown": row["shown"],
        "clicked": row["clicked"],
        "bookings": row["bookings"],
        "click_rate": _rate(row["clicked"], row["shown"]),
        "booking_rate": _rate(row["booked"], row["clicked"]),
    }


def _rate(part: int, whole: int) -> float | None:
    return part / whole if whole else None


def _count(conn: sqlite3.Connection, sql: str) -> int:
    count: int = conn.execute(sql).fetchone()[0]
    return count


def _newest_clicks(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        f"""
        SELECT {CLICK_COLUMNS},
               (SELECT COUNT(*) FROM bookings WHERE bookings.click_id = clicks.id) AS bookings
        FROM clicks
        JOIN offers_shown ON offers_shown.id = clicks.shown_id
        ORDER BY clicks.created_at DESC LIMIT ?
        """,  # noqa: S608 - only our own constant is inserted
        (MAX_ROWS,),
    )
    return [{**_click(row), "bookings": row["bookings"]} for row in rows]


def _newest_bookings(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    # LEFT JOIN keeps bookings that aren't linked to a click.
    rows = conn.execute(
        f"""
        SELECT bookings.*, {CLICK_COLUMNS}
        FROM bookings
        LEFT JOIN clicks ON clicks.id = bookings.click_id
        LEFT JOIN offers_shown ON offers_shown.id = clicks.shown_id
        ORDER BY bookings.id DESC LIMIT ?
        """,  # noqa: S608 - only our own constant is inserted
        (MAX_ROWS,),
    )
    return [_booking(row) for row in rows]


def _booking(row: sqlite3.Row) -> dict[str, Any]:
    names = ("id", "partner", "order_id", "subid", "amount", "currency", "received_at", "times_received")
    conflict = row["last_conflict"]
    return {
        **{name: row[name] for name in names},
        "last_conflict": json.loads(conflict) if conflict else None,
        "click": _click(row) if row["click_id"] else None,
    }


def _click(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["click_id"],
        "created_at": row["clicked_at"],
        "details": json.loads(row["click_details"]),
        "offer": {
            "shown_id": row["shown_id"],
            "offer_id": row["offer_id"],
            "partner": row["offer_partner"],
            "surface": row["surface"],
            "vendor_domain": row["vendor_domain"],
            "user_id": row["user_id"],
            "details": json.loads(row["shown_details"]),
            "created_at": row["shown_at"],
        },
    }
