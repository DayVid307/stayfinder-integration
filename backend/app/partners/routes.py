"""Click redirect and booking notification routes. Nothing here is specific to one partner."""

import html
import json
import logging
import sqlite3
from collections.abc import Iterable

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, Response

from app.clock import to_timestamp, utc_now
from app.ids import new_id
from app.partners.base import InvalidNotification, InvalidSignature
from app.partners.bookings import save_booking
from app.services import ServicesDep

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("/go/{shown_id}")
async def go(shown_id: str, request: Request, services: ServicesDep) -> Response:
    """Save a click and redirect to the partner. The query string holds the offer's details."""
    details = read_query(request)
    if details is None:
        return reject_click(["A detail was sent twice"])

    def find_partner(conn: sqlite3.Connection) -> str | None:
        row = conn.execute("SELECT partner FROM offers_shown WHERE id = ?", (shown_id,)).fetchone()
        return row["partner"] if row else None

    partner_name = await services.db.read(find_partner)
    if partner_name is None:
        return reject_click(["This offer is not known"])
    partner = services.partners[partner_name]

    problems = partner.validate(details)
    if problems:
        return reject_click(problems.values())

    click_id = new_id()
    link = partner.build_link(details, subid=click_id)

    def save_click(conn: sqlite3.Connection) -> None:
        conn.execute(
            "INSERT INTO clicks (id, shown_id, details, created_at) VALUES (?, ?, ?, ?)",
            (click_id, shown_id, json.dumps(details, ensure_ascii=False), to_timestamp(utc_now())),
        )

    # Save before redirecting: a booking can only be linked to a click we have.
    await services.db.write(save_click)
    # no-store: the browser must ask us every time, so every click gets its own ID.
    return RedirectResponse(link, status_code=302, headers={"Cache-Control": "no-store"})


@router.get("/partners/{partner_name}/notification")
async def receive_notification(partner_name: str, request: Request, services: ServicesDep) -> Response:
    """Check, save and answer a booking notification. Any reply but 200 makes the partner retry.

    Parameters differ per partner, so the partner module reads them. A database error isn't
    caught: nothing is saved and the server replies 500.
    """
    partner = services.partners.get(partner_name)
    if partner is None:
        raise HTTPException(status_code=404)

    query = read_query(request)
    if query is None:
        logger.warning("%s notification rejected: repeated parameter", partner_name)
        return PlainTextResponse("Repeated parameter", status_code=400)
    try:
        notification = partner.read_notification(query)
    except InvalidNotification as error:
        logger.warning("%s notification rejected: %s", partner_name, error)
        return PlainTextResponse(str(error), status_code=400)
    except InvalidSignature as error:
        logger.warning("%s notification rejected: wrong signature, %s", partner_name, error)
        return PlainTextResponse("Wrong signature", status_code=403)

    received_at = to_timestamp(utc_now())
    outcome = await services.db.write(
        lambda conn: save_booking(conn, partner_name, notification, received_at)
    )
    if outcome != "conflict":  # save_booking logs a conflict, with the fields that differ
        level = logging.WARNING if outcome == "not linked" else logging.INFO
        logger.log(level, "%s booking %r: %s", partner_name, notification.order_id, outcome)
    return PlainTextResponse("OK")


def read_query(request: Request) -> dict[str, str] | None:
    """The URL-decoded parameters, or None if one is repeated: we can't tell which value is meant."""
    pairs = request.query_params.multi_items()
    query = dict(pairs)
    return query if len(query) == len(pairs) else None


def reject_click(problems: Iterable[str]) -> HTMLResponse:
    """`problems` are our own fixed sentences, never something the user sent."""
    reasons = sorted(set(problems))
    logger.warning("Click rejected: %s", "; ".join(reasons))
    items = "".join(f"<li>{html.escape(reason)}</li>" for reason in reasons)
    page = f"""<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>This link can't be opened</title>
<h1>This link can't be opened</h1>
<ul>{items}</ul>
<p>Close this tab, check the details in the offer and try again.</p>
</html>"""
    return HTMLResponse(page, status_code=400)
