"""Saves the bookings that partners report."""

import json
import logging
import sqlite3
from typing import Literal

from app.partners.base import Notification

logger = logging.getLogger(__name__)

type Outcome = Literal["new", "not linked", "repeat", "conflict"]


def save_booking(
    conn: sqlite3.Connection, partner: str, notification: Notification, received_at: str
) -> Outcome:
    """Save a booking once per order ID. Run it with db.write(), so simultaneous calls wait their turn."""
    booking = conn.execute(
        "SELECT id, subid, amount, currency FROM bookings WHERE partner = ? AND order_id = ?",
        (partner, notification.order_id),
    ).fetchone()

    if booking is None:
        click_id = _find_click(conn, partner, notification.subid)
        conn.execute(
            """
            INSERT INTO bookings (partner, order_id, subid, click_id, amount, currency, received_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                partner,
                notification.order_id,
                notification.subid,
                click_id,
                notification.amount,
                notification.currency,
                received_at,
            ),
        )
        return "new" if click_id else "not linked"

    received = {
        "subid": notification.subid,
        "amount": notification.amount,
        "currency": notification.currency,
    }
    different = [name for name, value in received.items() if booking[name] != value]
    if not different:
        conn.execute("UPDATE bookings SET times_received = times_received + 1 WHERE id = ?", (booking["id"],))
        return "repeat"

    conflict = json.dumps({**received, "received_at": received_at}, ensure_ascii=False)
    conn.execute("UPDATE bookings SET last_conflict = ? WHERE id = ?", (conflict, booking["id"]))
    logger.warning(
        "%s booking %r: conflict, different %s", partner, notification.order_id, ", ".join(different)
    )
    return "conflict"


def _find_click(conn: sqlite3.Connection, partner: str, subid: str) -> str | None:
    """The click this booking came from, if it was a click to the same partner."""
    click = conn.execute(
        """
        SELECT clicks.id FROM clicks
        JOIN offers_shown ON offers_shown.id = clicks.shown_id
        WHERE clicks.id = ? AND offers_shown.partner = ?
        """,
        (subid, partner),
    ).fetchone()
    return click["id"] if click else None
