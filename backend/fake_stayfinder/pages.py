"""The fake partner's three pages. render() escapes every value, so text from a URL stays text."""

from html import escape
from string import Template
from typing import Any

from fastapi.responses import HTMLResponse

from fake_stayfinder.bookings import CURRENCY, Trip

TOP = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>StayFinder (fake)</title>
<style>
  body { margin: 0; background: #fff7ed; color: #431407; font-family: Georgia, serif; line-height: 1.5; }
  header { padding: 12px 24px; background: #9a3412; color: white; font-size: 24px; }
  .notice { margin: 0; padding: 8px 24px; background: #fed7aa; }
  main { max-width: 560px; padding: 8px 24px; overflow-wrap: anywhere; }
  button { padding: 10px 24px; border: 0; background: #9a3412; color: white; font: inherit; cursor: pointer; }
  .small { margin-top: 32px; font-size: 14px; }
</style>
</head>
<body>
<header>StayFinder</header>
<p class="notice">Fake StayFinder: a test site. Nothing is really booked.</p>
<main>
"""

BOTTOM = """
</main>
</body>
</html>
"""

SEARCH = """
<h1>Hotel in $dest</h1>
<p>$checkin to $checkout, nights: $nights, adults: $adults</p>
<p><strong>Total: $amount $currency</strong></p>
<form method="post" action="/book">
  <input type="hidden" name="booking_key" value="$booking_key">
  <input type="hidden" name="dest" value="$dest">
  <input type="hidden" name="checkin" value="$checkin">
  <input type="hidden" name="checkout" value="$checkout">
  <input type="hidden" name="adults" value="$adults">
  <input type="hidden" name="aff" value="$aff">
  <input type="hidden" name="subid" value="$subid">
  <button>Book</button>
</form>
<p class="small">Received from the link: aff = $aff, subid = $subid</p>
"""

CONFIRMATION = """
<h1>Booking confirmed</h1>
<p>Order <strong>$order_id</strong></p>
<p>$dest, $checkin to $checkout, adults: $adults</p>
<p><strong>Total: $amount $currency</strong></p>
<p class="small">For the tester: $result</p>
"""

ERROR = """
<h1>This link doesn't work</h1>
<p>$message</p>
"""


def render(body: str, values: dict[str, Any], status_code: int = 200) -> HTMLResponse:
    escaped = {name: escape(str(value)) for name, value in values.items()}
    return HTMLResponse(Template(TOP + body + BOTTOM).substitute(escaped), status_code)


def search_page(trip: Trip, booking_key: str) -> HTMLResponse:
    values = {
        "dest": trip.dest,
        "checkin": trip.checkin,
        "checkout": trip.checkout,
        "nights": trip.nights,
        "adults": trip.adults,
        "amount": trip.amount,
        "currency": CURRENCY,
        "aff": trip.aff,
        "subid": trip.subid,
        "booking_key": booking_key,
    }
    return render(SEARCH, values)


def confirmation_page(order: dict[str, Any], notification: dict[str, Any]) -> HTMLResponse:
    return render(CONFIRMATION, {**order, "result": describe_result(notification)})


def error_page(message: str) -> HTMLResponse:
    return render(ERROR, {"message": message}, status_code=400)


def describe_result(notification: dict[str, Any]) -> str:
    if notification["status_code"] == 200:
        return "the booking notification was accepted."
    if notification["status_code"] is None and notification["error"] is None:
        return "the booking notification has no result yet."
    reason = notification["error"] or f"the reply was {notification['status_code']}"
    return f"the booking notification was not accepted: {reason}. You can re-send it from the admin page."
