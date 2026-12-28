"""StayFinder's link format, rules and signature."""

import hashlib
import hmac
import re
from collections.abc import Callable, Mapping
from datetime import date, datetime, timedelta
from urllib.parse import quote, urlencode

from app.clock import utc_now
from app.partners.base import Details, InvalidNotification, InvalidSignature, Notification, Partner

MAX_CITY_LENGTH = 100


class StayFinder(Partner):
    detail_names = frozenset({"dest", "checkin", "checkout", "adults"})

    def __init__(
        self, base_url: str, affiliate_id: str, secret: str, now: Callable[[], datetime] = utc_now
    ) -> None:
        self._base_url = base_url
        self._affiliate_id = affiliate_id
        self._secret = secret
        self._now = now  # tests pass a fixed time

    def build_link(self, details: Details, subid: str) -> str:
        parameters = {
            "dest": details["dest"],
            "checkin": details["checkin"],
            "checkout": details["checkout"],
            "adults": details["adults"],
            "aff": self._affiliate_id,
            "subid": subid,
        }
        # quote writes a space as %20. The default writes "+", which not every site decodes.
        return f"{self._base_url.rstrip('/')}/search?{urlencode(parameters, quote_via=quote)}"

    def validate(self, details: Details) -> dict[str, str]:
        problems = {name: "This detail is not known" for name in details.keys() - self.detail_names}

        dest = details.get("dest", "")
        if not dest.strip():
            problems["dest"] = "City is missing"
        elif len(dest) > MAX_CITY_LENGTH:
            problems["dest"] = "City is too long"
        elif not _is_valid_unicode(dest):
            problems["dest"] = "City contains characters that can't be used"

        # The server runs in UTC, where it can already be tomorrow for the user.
        earliest = self._now().date() - timedelta(days=1)

        checkin = _parse_date(details.get("checkin", ""))
        if checkin is None:
            problems["checkin"] = "Check-in must be a date"
        elif checkin < earliest:
            problems["checkin"] = "Check-in is in the past"

        checkout = _parse_date(details.get("checkout", ""))
        if checkout is None:
            problems["checkout"] = "Check-out must be a date"
        elif checkout <= earliest:
            # Wrong for every possible check-in, so ask again even if check-in is wrong too.
            problems["checkout"] = "Check-out is in the past"
        elif checkin is not None and "checkin" not in problems and checkout <= checkin:
            problems["checkout"] = "Check-out must be after check-in"

        if not re.fullmatch("[1-9][0-9]?", details.get("adults", "")):
            problems["adults"] = "Adults must be a number from 1 to 99"

        return problems

    def read_notification(self, query: Mapping[str, str]) -> Notification:
        for name in ("subid", "order_id", "amount", "currency", "sig"):
            if name not in query:
                raise InvalidNotification(f"{name} is missing")
        if not query["order_id"]:
            raise InvalidNotification("order_id is empty")

        notification = Notification(
            subid=query["subid"],
            order_id=query["order_id"],
            amount=query["amount"],
            currency=query["currency"],
        )
        # Compare bytes: compare_digest raises an error for text with non-ASCII characters.
        if not hmac.compare_digest(self._sign(notification).encode(), query["sig"].encode()):
            # The order ID is only a claim here. repr and the cut keep it safe to log.
            raise InvalidSignature(f"claimed order_id {notification.order_id[:100]!r}")
        return notification

    def _sign(self, notification: Notification) -> str:
        message = "|".join(
            (notification.subid, notification.order_id, notification.amount, notification.currency)
        )
        return hmac.new(self._secret.encode(), message.encode(), hashlib.sha256).hexdigest()


def _parse_date(value: str) -> date | None:
    """Return the date if `value` is exactly YYYY-MM-DD, otherwise None."""
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        return None
    # fromisoformat also accepts 20270108, which StayFinder doesn't.
    return parsed if parsed.isoformat() == value else None


def _is_valid_unicode(value: str) -> bool:
    """JSON can carry half of a surrogate pair, which can't be saved or put in a link."""
    try:
        value.encode()
    except UnicodeEncodeError:
        return False
    return True
