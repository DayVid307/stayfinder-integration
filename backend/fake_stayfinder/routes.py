import secrets
from typing import Any
from urllib.parse import parse_qsl

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, ConfigDict

from fake_stayfinder.bookings import InvalidTrip, read_trip, save_order
from fake_stayfinder.notifications import (
    UnknownNotification,
    Values,
    copy_notification,
    find_notification,
    list_notifications,
    save_notification,
    send_notification,
    sign,
)
from fake_stayfinder.pages import confirmation_page, error_page, search_page
from fake_stayfinder.services import ServicesDep

router = APIRouter()


@router.get("/healthz")
async def healthz(services: ServicesDep) -> dict[str, str]:
    await services.db.read(lambda conn: conn.execute("SELECT 1").fetchone())
    return {"status": "ok"}


@router.get("/search")
async def search(request: Request) -> HTMLResponse:
    try:
        trip = read_trip(request.query_params)
    except InvalidTrip as problem:
        return error_page(str(problem))
    return search_page(trip, booking_key=secrets.token_urlsafe(16))


@router.post("/book")
async def book(request: Request, services: ServicesDep) -> HTMLResponse:
    # Read by hand because FastAPI's Form needs another package.
    body = (await request.body()).decode(errors="replace")
    form = dict(parse_qsl(body, keep_blank_values=True))
    booking_key = form.get("booking_key")
    if not booking_key:
        return error_page("Missing: booking_key. Open the search page again.")
    try:
        trip = read_trip(form)
    except InvalidTrip as problem:
        return error_page(str(problem))

    settings = services.settings
    order, is_new = await services.db.write(
        lambda conn: save_order(conn, trip, booking_key, settings.secret, settings.notification_url)
    )
    # The order is saved by now, so a failed send can't lose it.
    if is_new:
        notification = await send_notification(services, order["notification_id"])
    else:
        notification = await services.db.read(lambda conn: find_notification(conn, order["notification_id"]))
    return confirmation_page(order, notification)


# The control API, for the reviewer's tests. A real partner would not have it.


class CustomValues(BaseModel):
    """The four values must be present, so a typing mistake isn't taken for a test. null leaves one out."""

    model_config = ConfigDict(extra="forbid")

    subid: str | None
    order_id: str | None
    amount: str | None
    currency: str | None
    sig: str | None = None


@router.get("/api/notifications")
async def get_notifications(services: ServicesDep) -> dict[str, list[dict[str, Any]]]:
    return {"notifications": await services.db.read(list_notifications)}


@router.post("/api/notifications")
async def send_custom_notification(custom: CustomValues, services: ServicesDep) -> dict[str, Any]:
    signature = custom.sig
    if "sig" not in custom.model_fields_set:
        signature = sign(
            services.settings.secret, custom.subid, custom.order_id, custom.amount, custom.currency
        )
    values = Values(custom.subid, custom.order_id, custom.amount, custom.currency, signature)
    target = services.settings.notification_url
    notification_id = await services.db.write(lambda conn: save_notification(conn, values, target))
    return await send_notification(services, notification_id)


@router.post("/api/notifications/{notification_id}/resend")
async def resend_notification(notification_id: int, services: ServicesDep) -> dict[str, Any]:
    target = services.settings.notification_url
    try:
        new_id = await services.db.write(lambda conn: copy_notification(conn, notification_id, target))
    except UnknownNotification:
        raise HTTPException(404, "No notification with this ID") from None
    return await send_notification(services, new_id)
