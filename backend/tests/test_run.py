import asyncio
import logging
import os
import signal
import socket
import subprocess
import sys
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI

import run
from app.pages import FRONTEND_DIR
from app.services import ServicesDep
from fake_stayfinder.services import ServicesDep as FakeServicesDep


def open_socket() -> socket.socket:
    return socket.create_server(("127.0.0.1", 0))


def url_of(sock: socket.socket) -> str:
    return f"http://127.0.0.1:{sock.getsockname()[1]}"


@pytest.mark.anyio
async def test_servers_can_call_each_other_without_blocking(product_app: FastAPI, fake_app: FastAPI) -> None:
    """our app -> fake -> our app, all before the first reply. A blocking call would hang here."""
    product_socket, fake_socket = open_socket(), open_socket()
    product_url, fake_url = url_of(product_socket), url_of(fake_socket)

    @product_app.get("/test/call-fake")
    async def call_fake(services: ServicesDep) -> int:
        return (await services.http.get(f"{fake_url}/test/call-product")).status_code

    @fake_app.get("/test/call-product")
    async def call_product(services: FakeServicesDep) -> int:
        return (await services.http.get(f"{product_url}/healthz")).status_code

    stop = asyncio.Event()
    running = asyncio.create_task(
        run.run_servers([(product_app, product_socket), (fake_app, fake_socket)], stop)
    )
    async with asyncio.timeout(10), httpx.AsyncClient(timeout=10) as client:
        responses = await asyncio.gather(*(client.get(f"{product_url}/test/call-fake") for _ in range(20)))
        assert [response.json() for response in responses] == [200] * 20
        stop.set()
        assert await running == 0


@pytest.mark.anyio
async def test_one_failed_server_stops_the_other() -> None:
    events = []

    @asynccontextmanager
    async def healthy(_: FastAPI) -> AsyncIterator[None]:
        events.append("started")
        yield
        events.append("stopped")

    @asynccontextmanager
    async def broken(_: FastAPI) -> AsyncIterator[None]:
        await asyncio.sleep(0.3)  # let the other server start first
        raise RuntimeError("can't start")
        yield

    targets = [(FastAPI(lifespan=healthy), open_socket()), (FastAPI(lifespan=broken), open_socket())]
    async with asyncio.timeout(10):
        assert await run.run_servers(targets, asyncio.Event()) == 1
    assert events == ["started", "stopped"]


def test_access_log_has_no_query_string() -> None:
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        '%s - "%s %s HTTP/%s" %d',
        ("127.0.0.1:5000", "GET", "/partners/x/notification?sig=abc", "1.1", 200),
        None,
    )
    assert run.shorten_access_log(record)
    assert record.getMessage() == "GET /partners/x/notification 200"


# The tests below run the real command.


@pytest.fixture
def env(tmp_path: Path, offers_file: Path) -> dict[str, str]:
    with open_socket() as first, open_socket() as second:
        ports = first.getsockname()[1], second.getsockname()[1]
    return {
        **os.environ,
        "APP_PORT": str(ports[0]),
        "FAKE_PORT": str(ports[1]),
        "STAYFINDER_SECRET": "test-secret",
        "FAKE_SECRET": "test-secret",
        "DATABASE_PATH": str(tmp_path / "app.db"),
        "FAKE_DATABASE_PATH": str(tmp_path / "fake.db"),
        "OFFERS_FILE": str(offers_file),
    }


@pytest.fixture
def frontend_build() -> None:
    if not FRONTEND_DIR.exists():
        pytest.fail("Build the frontend first: make build")


def start(env: dict[str, str]) -> subprocess.Popen[str]:
    return subprocess.Popen([sys.executable, run.__file__], env=env, stderr=subprocess.PIPE, text=True)


@pytest.mark.usefixtures("frontend_build")
@pytest.mark.parametrize("signal_number", [signal.SIGTERM, signal.SIGINT])
def test_signal_stops_both_servers(env: dict[str, str], signal_number: signal.Signals) -> None:
    with start(env) as process:
        transport = httpx.HTTPTransport(retries=5)  # wait for the ports to open
        with httpx.Client(transport=transport) as client:
            for port in (env["APP_PORT"], env["FAKE_PORT"]):
                assert client.get(f"http://127.0.0.1:{port}/healthz?sig=abc").status_code == 200
        process.send_signal(signal_number)
        _, log = process.communicate(timeout=10)
    assert process.returncode == 0
    assert log.count("Application shutdown complete") == 2
    assert "GET /healthz 200" in log
    assert "sig=abc" not in log


@pytest.mark.usefixtures("frontend_build")
def test_busy_port_stops_startup(env: dict[str, str]) -> None:
    with socket.create_server(("127.0.0.1", int(env["FAKE_PORT"]))), start(env) as process:
        _, log = process.communicate(timeout=10)
    assert process.returncode == 1
    assert "Can't start" in log
    assert "Application startup" not in log


@pytest.mark.usefixtures("frontend_build")
def test_missing_secret_stops_startup(env: dict[str, str]) -> None:
    with start({**env, "STAYFINDER_SECRET": ""}) as process:
        _, log = process.communicate(timeout=10)
    assert process.returncode == 1
    assert "STAYFINDER_SECRET must be set" in log


@pytest.mark.usefixtures("frontend_build")
@pytest.mark.parametrize(
    ("damage", "problem"),
    [
        (lambda text: text.replace("share_of_users: 100", "share_of_users: 150"), "share_of_users: Input"),
        (lambda text: text.replace("partner: stayfinder", "partner: nobody"), "unknown partner 'nobody'"),
        (lambda text: "offers: [", "line 1"),
        (lambda text: None, "No such file"),
    ],
    ids=["bad value", "unknown partner", "bad YAML", "missing"],
)
def test_invalid_offers_file_stops_startup_with_one_message(
    env: dict[str, str],
    offers_file: Path,
    tmp_path: Path,
    damage: Callable[[str], str | None],
    problem: str,
) -> None:
    broken = tmp_path / "offers.yaml"
    content = damage(offers_file.read_text())
    if content is not None:
        broken.write_text(content)
    with start({**env, "OFFERS_FILE": str(broken)}) as process:
        _, log = process.communicate(timeout=10)
    assert process.returncode == 1
    assert log.startswith(f"Can't start: {broken}: ")
    assert problem in log
    assert "Traceback" not in log


@pytest.mark.usefixtures("frontend_build")
def test_unexpected_error_keeps_its_traceback(env: dict[str, str], tmp_path: Path) -> None:
    with start({**env, "DATABASE_PATH": str(tmp_path)}) as process:  # a folder, not a file
        _, log = process.communicate(timeout=10)
    assert process.returncode == 1
    assert "Traceback" in log
    assert "unable to open database file" in log
