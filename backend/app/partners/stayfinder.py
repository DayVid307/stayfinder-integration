"""StayFinder's link format, rules and signature. Placeholder until T03."""

from collections.abc import Mapping

from app.partners.base import Details, Notification, Partner


class StayFinder(Partner):
    detail_names = frozenset({"dest", "checkin", "checkout", "adults"})

    def __init__(self, base_url: str, affiliate_id: str, secret: str) -> None:
        self._base_url = base_url
        self._affiliate_id = affiliate_id
        self._secret = secret

    def build_link(self, details: Details, subid: str) -> str:
        raise NotImplementedError("T03")

    def validate(self, details: Details) -> dict[str, str]:
        return {}  # T03. Accepts everything for now, so T02 can show offers.

    def read_notification(self, query: Mapping[str, str]) -> Notification:
        raise NotImplementedError("T03")
