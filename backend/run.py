"""Starts our product and the fake partner in one process, and stops them together.

The only production file that imports both packages.
"""

import asyncio
import contextlib
import logging
import signal
import socket
import sys
from collections.abc import Generator, Sequence

import uvicorn
from fastapi import FastAPI

import app.server
import app.settings
import fake_stayfinder.server
import fake_stayfinder.settings
from app.offers.config import OffersFileError
from app.pages import FRONTEND_DIR

logger = logging.getLogger(__name__)


class Server(uvicorn.Server):
    @contextlib.contextmanager
    def capture_signals(self) -> Generator[None]:
        # Each uvicorn server normally installs its own signal handlers, and the second
        # would replace the first. main() handles signals for both instead.
        yield


def main() -> int:
    configure_logging()
    if not FRONTEND_DIR.exists():
        sys.exit("The frontend is not built. Run: make build")
    try:
        app_settings = app.settings.Settings.from_env()
        fake_settings = fake_stayfinder.settings.Settings.from_env()
        # Take both ports before starting anything, so a busy port can't leave us half started.
        app_socket = socket.create_server((app_settings.host, app_settings.port))
        fake_socket = socket.create_server((fake_settings.host, fake_settings.port))
    except (app.settings.SettingsError, fake_stayfinder.settings.SettingsError, OSError) as error:
        sys.exit(f"Can't start: {error}")

    try:
        targets = [
            (app.server.create_app(app_settings), app_socket),
            (fake_stayfinder.server.create_app(fake_settings), fake_socket),
        ]
    except OffersFileError as error:  # only this one: anything unexpected keeps its traceback
        sys.exit(f"Can't start: {error}")
    logger.info("Our product: port %d. Fake StayFinder: port %d.", app_settings.port, fake_settings.port)
    return asyncio.run(run_until_signal(targets))


async def run_until_signal(targets: Sequence[tuple[FastAPI, socket.socket]]) -> int:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signal_number in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(signal_number, stop.set)
    return await run_servers(targets, stop)


async def run_servers(targets: Sequence[tuple[FastAPI, socket.socket]], stop: asyncio.Event) -> int:
    """Run until `stop` is set or a server stops by itself. Returns the process exit code."""
    servers = [
        # log_config=None: use our logging setup. 5 seconds fits inside Docker's 10 to stop.
        Server(uvicorn.Config(app, lifespan="on", log_config=None, timeout_graceful_shutdown=5))
        for app, _ in targets
    ]
    serving = [
        asyncio.create_task(serve(server, sock)) for server, (_, sock) in zip(servers, targets, strict=True)
    ]
    stop_requested = asyncio.create_task(stop.wait())
    await asyncio.wait([*serving, stop_requested], return_when=asyncio.FIRST_COMPLETED)

    failed = not stop.is_set()
    if failed:
        logger.error("A server stopped unexpectedly. Stopping the other one.")
    stop_requested.cancel()
    for server in servers:
        server.should_exit = True
    await asyncio.gather(*serving)
    return 1 if failed else 0


async def serve(server: Server, sock: socket.socket) -> None:
    try:
        await server.serve(sockets=[sock])
    except SystemExit:
        # uvicorn exits the process when startup fails, after logging why. Catch it, so
        # run_servers() can stop the other server properly.
        pass
    except Exception:
        logger.exception("Server crashed")


def configure_logging() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # httpx logs full URLs, and a notification's URL contains its signature.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").addFilter(shorten_access_log)


def shorten_access_log(record: logging.LogRecord) -> bool:
    """Log only method, path and status. Query strings carry signatures and user details."""
    if isinstance(record.args, tuple) and len(record.args) == 5:
        _client, method, url, _http_version, status = record.args
        record.msg = "%s %s %s"
        record.args = (method, str(url).split("?")[0], status)
    return True


if __name__ == "__main__":
    sys.exit(main())
