"""What every partner module provides. Shared code uses only this."""

from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass

# Detail name to value. Values are always text: dates as YYYY-MM-DD, numbers as "2".
type Details = dict[str, str]


@dataclass(frozen=True)
class Notification:
    """A booking report with a correct signature. Values are exactly as received."""

    subid: str
    order_id: str
    amount: str
    currency: str


class InvalidNotification(Exception):
    """A parameter is missing, or the order ID is empty. Reply 400."""


class InvalidSignature(Exception):
    """The signature is wrong. Reply 403."""


class Partner(ABC):
    @abstractmethod
    def build_link(self, details: Details, subid: str) -> str:
        """Return the partner URL. `details` must have passed validate()."""

    @abstractmethod
    def validate(self, details: Details) -> dict[str, str]:
        """Return a problem for each missing or unusable detail, by name. Empty means valid."""

    @abstractmethod
    def read_notification(self, query: Mapping[str, str]) -> Notification:
        """Check URL-decoded parameters. Raises InvalidNotification or InvalidSignature."""
