"""Test-only routes that control the fake partner over HTTP."""

import asyncio
import json
import logging
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from app.services import Services, ServicesDep

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/test-tools/notifications")

# The fake waits up to 5 seconds for our own notification route, and the browser gives up
# after 10. Staying between them lets the user see what really happened.
TIMEOUT_SECONDS = 8


@router.get("")
async def list_notifications(services: ServicesDep) -> JSONResponse:
    return await ask_stayfinder(services, "GET", "/api/notifications")


@router.post("")
async def send_notification(values: dict[str, Any], services: ServicesDep) -> JSONResponse:
    """The values aren't checked here: sending wrong ones is what this is for."""
    return await ask_stayfinder(services, "POST", "/api/notifications", json.dumps(values))


@router.post("/{notification_id}/resend")
async def resend_notification(notification_id: int, services: ServicesDep) -> JSONResponse:
    return await ask_stayfinder(services, "POST", f"/api/notifications/{notification_id}/resend")


async def ask_stayfinder(
    services: Services, method: str, path: str, json_body: str | None = None
) -> JSONResponse:
    """Pass a request on, and its answer back. Without a usable answer, reply 502."""
    try:
        # httpx's own timeout applies to each step separately. This one covers the whole request.
        async with asyncio.timeout(TIMEOUT_SECONDS):
            reply = await services.http.request(
                method,
                services.settings.stayfinder_control_url + path,
                content=json_body,
                headers={"Content-Type": "application/json"} if json_body is not None else None,
                timeout=TIMEOUT_SECONDS,
            )
        if reply.status_code in (200, 404, 422):
            return JSONResponse(reply.json(), reply.status_code)
        problem = f"status {reply.status_code}"
        message = "StayFinder answered with an error"
    except (TimeoutError, httpx.TimeoutException):
        problem = "timeout"
        message = "StayFinder didn't answer in time"
        if method == "POST":
            message += ". The notification may have been sent, so check the list"
    except (httpx.HTTPError, httpx.InvalidURL) as error:
        problem = type(error).__name__
        message = "StayFinder can't be reached"
    except ValueError:
        problem = "not JSON"
        message = "StayFinder's answer can't be read"

    # Never log the body: it holds the values and the signature.
    logger.warning("StayFinder control API, %s %s: %s", method, path, problem)
    raise HTTPException(502, message)
