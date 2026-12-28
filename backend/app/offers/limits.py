"""Who may see an offer, and how often. Saves every offer shown, which is what gets counted."""

import hashlib
import json
import sqlite3
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from app.clock import to_timestamp
from app.db import Database
from app.ids import new_id
from app.offers.matching import Match
from app.offers.models import Offer


@dataclass(frozen=True)
class Visit:
    """Who would see the offer, where and when."""

    user_id: str
    conversation_id: str
    surface: Literal["chat", "site"]
    vendor_domain: str | None
    now: datetime  # UTC


async def save_first_allowed(
    db: Database, matches: Sequence[Match], visit: Visit
) -> tuple[str, Match] | None:
    """Save the first match that passes its limits. Returns its new shown ID and the match."""
    candidates = [match for match in matches if in_share(match.offer, visit.user_id)]
    if not candidates:
        return None

    def save(conn: sqlite3.Connection) -> tuple[str, Match] | None:
        for match in candidates:
            if _shown_today(conn, match.offer, visit) < match.offer.limits.max_per_user_per_day:
                return _insert(conn, match, visit), match
        return None

    # db.write lets only one request at a time count and insert, so two simultaneous
    # requests can't both take the last place.
    return await db.write(save)


def in_share(offer: Offer, user_id: str) -> bool:
    """Give each user a fixed number from 0 to 99 per offer, and compare it with the share."""
    digest = hashlib.sha256(f"{offer.id}|{user_id}".encode()).hexdigest()
    return int(digest, 16) % 100 < offer.limits.share_of_users


def _shown_today(conn: sqlite3.Connection, offer: Offer, visit: Visit) -> int:
    start_of_day = visit.now.replace(hour=0, minute=0, second=0, microsecond=0)
    count: int = conn.execute(
        "SELECT COUNT(*) FROM offers_shown WHERE offer_id = ? AND user_id = ? AND created_at >= ?",
        (offer.id, visit.user_id, to_timestamp(start_of_day)),
    ).fetchone()[0]
    return count


def _insert(conn: sqlite3.Connection, match: Match, visit: Visit) -> str:
    shown_id = new_id()
    conn.execute(
        """
        INSERT INTO offers_shown (id, offer_id, partner, surface, vendor_domain,
                                  user_id, conversation_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            shown_id,
            match.offer.id,
            match.offer.partner,
            visit.surface,
            visit.vendor_domain,
            visit.user_id,
            visit.conversation_id,
            json.dumps(match.details),
            to_timestamp(visit.now),
        ),
    )
    return shown_id
