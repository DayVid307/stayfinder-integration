"""Signs, sends and records booking notifications."""

import asyncio
import hashlib
import hmac
import logging
import sqlite3
from dataclasses import dataclass
from typing import Any

import httpx

from fake_stayfinder.clock import now
from fake_stayfinder.services import Services

logger = logging.getLogger(__name__)

# The booking page waits for the send, so this is also the longest it can be delayed.
SEND_TIMEOUT_SECONDS = 5
SAVED_RESPONSE_LENGTH = 500


class UnknownNotification(Exception):
    """No notification has this ID."""


@dataclass(frozen=True)
class Values:
    """The query parameters to send. None leaves the parameter out."""

    subid: str | None
    order_id: str | None
    amount: str | None
    currency: str | None
    sig: str | None


def sign(
    secret: str, subid: str | None, order_id: str | None, amount: str | None, currency: str | None
) -> str:
    """Sign the plain values, before URL encoding. A value that is left out counts as empty."""
    message = "|".join(value or "" for value in (subid, order_id, amount, currency))
    return hmac.new(secret.encode(), message.encode(), hashlib.sha256).hexdigest()


def save_notification(
    conn: sqlite3.Connection, values: Values, target: str, resend_of: int | None = None
) -> int:
    """Record an attempt that is about to be made. Returns its ID."""
    row = conn.execute(
        """
        INSERT INTO notifications
            (resend_of, subid, order_id, amount, currency, sig, target, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
        """,
        (
            resend_of,
            values.subid,
            values.order_id,
            values.amount,
            values.currency,
            values.sig,
            target,
            now(),
        ),
    ).fetchone()
    notification_id: int = row["id"]
    return notification_id


def copy_notification(conn: sqlite3.Connection, notification_id: int, target: str) -> int:
    """Record a re-send with exactly the same values. Returns the new ID."""
    original = find_notification(conn, notification_id)
    values = Values(
        subid=original["subid"],
        order_id=original["order_id"],
        amount=original["amount"],
        currency=original["currency"],
        sig=original["sig"],
    )
    return save_notification(conn, values, target, resend_of=notification_id)


def find_notification(conn: sqlite3.Connection, notification_id: int) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM notifications WHERE id = ?", (notification_id,)).fetchone()
    if row is None:
        raise UnknownNotification
    return dict(row)


def list_notifications(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    return [dict(row) for row in conn.execute("SELECT * FROM notifications ORDER BY id DESC")]


async def send_notification(services: Services, notification_id: int) -> dict[str, Any]:
    """Send a saved notification once and record the result. Returns the updated entry.

    A failed send is a normal result here, not an exception.
    """
    entry = await services.db.read(lambda conn: find_notification(conn, notification_id))
    names = ("subid", "order_id", "amount", "currency", "sig")
    params = {name: entry[name] for name in names if entry[name] is not None}

    status_code, response_body, error = None, None, None
    try:
        # httpx's own timeout applies to each step separately. This one covers the whole request.
        async with asyncio.timeout(SEND_TIMEOUT_SECONDS):
            response = await services.http.get(entry["target"], params=params)
        status_code, response_body = response.status_code, response.text[:SAVED_RESPONSE_LENGTH]
    except (TimeoutError, httpx.TimeoutException):
        error = "No answer in time"
    except httpx.ConnectError:
        error = "Could not connect"
    except httpx.InvalidURL:
        error = "Not a usable URL. The values may be too long"
    except httpx.HTTPError as problem:
        error = f"Request failed ({type(problem).__name__})"

    # Log only the ID and result. The URL carries the signature.
    if status_code != 200:
        logger.warning("Notification %d was not accepted: %s", notification_id, error or status_code)

    def save_result(conn: sqlite3.Connection) -> None:
        conn.execute(
            "UPDATE notifications SET status_code = ?, response_body = ?, error = ? WHERE id = ?",
            (status_code, response_body, error, notification_id),
        )

    await services.db.write(save_result)
    return {**entry, "status_code": status_code, "response_body": response_body, "error": error}
