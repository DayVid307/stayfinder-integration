import time
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

import pytest

from fake_stayfinder.settings import Settings

TRIP = {
    "dest": "Rome",
    "checkin": "2027-01-08",
    "checkout": "2027-01-11",
    "adults": "2",
    "aff": "AFF-7731",
    "subid": "click-1",
}


class Receiver:
    """Stands in for the partner's customer: a real HTTP server that records raw requests."""

    def __init__(self) -> None:
        self.requests: list[str] = []
        self.status = 200
        self.delay_seconds = 0.0
        receiver = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                receiver.requests.append(self.path)
                time.sleep(receiver.delay_seconds)
                self.send_response(receiver.status)
                self.end_headers()
                self.wfile.write(b"<b>reply</b>")

            def log_message(self, *args: object) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}/hook"


@pytest.fixture
def receiver() -> Iterator[Receiver]:
    receiver = Receiver()
    thread = Thread(target=receiver.server.serve_forever, args=(0.01,))
    thread.start()
    yield receiver
    receiver.server.shutdown()
    receiver.server.server_close()
    thread.join()


@pytest.fixture
def fake_settings(tmp_path: Path, receiver: Receiver) -> Settings:
    """Replaces the shared fixture, so fake_client notifies the receiver."""
    return Settings.from_env(
        {
            "FAKE_SECRET": "sf_test_secret_123",
            "FAKE_DATABASE_PATH": str(tmp_path / "fake.db"),
            "FAKE_NOTIFICATION_URL": receiver.url,
        }
    )
