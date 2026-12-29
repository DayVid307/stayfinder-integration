"""Checks the full flow over HTTP against a running app: offer, click, booking, admin data.

Usage: python3 scripts/end_to_end.py <our address> <StayFinder's address>

It calls the servers as the browser would, but doesn't run the browser's own code. It needs
the real config/offers.yaml, and only Python's standard library.
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta, timezone
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

APP, STAYFINDER = (address.rstrip("/") for address in sys.argv[1:3])
USER = {"user_id": "end-to-end", "conversation_id": "end-to-end"}


def main() -> None:
    today = datetime.now(timezone.utc).date()

    step("Chat: a complete sentence, booked")
    card = ask_chat("hotel in Rome next weekend for 2")
    details = card_values(card)
    check_weekend(details, today)
    expect("city and adults", (details["dest"], details["adults"]), ("Rome", "2"))
    book_and_check_link(card, details, surface="chat", domain=None)

    step("Chat: missing details are asked for")
    card = ask_chat("hotel in Rome")
    expect("details", card_values(card), {"dest": "Rome", "checkin": None, "checkout": None, "adults": None})
    clicks = overview()["clicks"]["total"]
    expect("status of a click without them", click(card, {"dest": "Rome"})[0], 400)
    expect("clicks saved", overview()["clicks"]["total"], clicks)

    step("Website: a home page gets no offer")
    shown = overview()["performance"]["site"]["shown"]
    expect("offer", visit("staybook.example", "https://www.staybook.example/"), None)
    expect("offers shown", overview()["performance"]["site"]["shown"], shown)

    # Copied from frontend/src/sites/sample-sites.ts, with our own dates. Update both together.
    arrival, departure = str(today + timedelta(days=14)), str(today + timedelta(days=17))
    trip = {"checkin": arrival, "checkout": departure, "adults": "2"}
    step("Website: a search with only a city, booked after filling in the rest")
    card = visit("staybook.example", "https://www.staybook.example/search?city=Rome")
    if card is None:
        fail("no offer for a search with only a city")
    expect("details", card_values(card), {"dest": "Rome", "checkin": None, "checkout": None, "adults": None})
    book_and_check_link(card, {"dest": "Rome", **trip}, surface="site", domain="staybook.example")
    step("Website: StayBook, booked")
    address = f"https://www.staybook.example/search?city=Rome&from={arrival}&to={departure}&guests=2"
    visit_and_book("staybook.example", address, {"dest": "Rome", **trip})
    step("Website: Agodo, booked")
    address = (
        f"https://www.agodo.example/search?place=S%C3%A3o+Paulo&arrive={arrival}&leave={departure}&adults=2"
    )
    order_id = visit_and_book("agodo.example", address, {"dest": "São Paulo", **trip})
    step("Website: not listed")
    expect("offer", ask_site("other.example", {"dest": "Rome"}), None)

    step("Re-send: still one booking")
    total = overview()["bookings"]["total"]
    sent = get_json("/api/test-tools/notifications")["notifications"][0]
    expect("newest notification", sent["order_id"], order_id)
    reply = post_json(f"/api/test-tools/notifications/{sent['id']}/resend", {})
    expect("reply to the re-send", reply["status_code"], 200)
    expect("times received", find_booking(order_id)["times_received"], 2)

    step("Conflict: the first amount is kept")
    values = {name: sent[name] for name in ("subid", "order_id", "amount", "currency")}
    reply = post_json("/api/test-tools/notifications", {**values, "amount": "999.00"})
    expect("reply to the conflict", reply["status_code"], 200)
    booking = find_booking(order_id)
    expect("amount", booking["amount"], sent["amount"])
    expect("conflicting amount", booking["last_conflict"]["amount"], "999.00")

    step("Wrong signature: refused")
    forged = {**values, "order_id": "forged", "sig": "wrong"}
    expect("reply", post_json("/api/test-tools/notifications", forged)["status_code"], 403)
    expect("total bookings after all three", overview()["bookings"]["total"], total)

    print("End-to-end checks passed")


# The user's steps


def ask_chat(message: str) -> dict:
    card = post_json("/api/chat", {**USER, "message": message})["offer"]
    if card is None:
        fail(f"no offer for {message!r}")
    return card


def ask_site(domain: str, details: dict) -> dict | None:
    body = {**USER, "offer_id": "stayfinder-hotels", "domain": domain, "details": details}
    return post_json("/api/offers/site", body)["offer"]


def visit(domain: str, address: str) -> dict | None:
    """Read the address with the names in the rules, as the browser does, and ask for an offer.

    The browser would first run its timer, and only with the must_have details. We ask at once,
    and also without them, to check that the server refuses.
    """
    vendors = get_json("/api/site-rules")["offers"][0]["vendors"]
    fields = next((vendor["fields"] for vendor in vendors if vendor["domain"] == domain), None)
    if fields is None:
        fail(f"{domain} is not in the site rules")
    parameters = dict(parse_qsl(urlsplit(address).query))
    details = {ours: parameters[theirs] for ours, theirs in fields.items() if theirs in parameters}
    return ask_site(domain, details)


def visit_and_book(domain: str, address: str, trip: dict) -> str:
    card = visit(domain, address)
    if card is None:
        fail(f"no offer on {domain}")
    expect("details in the card", card_values(card), trip)
    return book_and_check_link(card, trip, surface="site", domain=domain)


def book_and_check_link(card: dict, details: dict, surface: str, domain: str | None) -> str:
    """Click the offer, book, and check that the booking leads back to both. Returns the order ID."""
    status, link = click(card, details)
    expect("status of the click", status, 302)
    expect("address of the redirect", link.split("?")[0], f"{STAYFINDER}/search")
    sent = dict(parse_qsl(urlsplit(link).query))
    subid = sent.pop("subid")
    expect("details in the link", sent, {**details, "aff": "AFF-7731"})

    form = SearchForm()
    form.feed(request(link)[1])
    page = request(f"{STAYFINDER}/book", urlencode(form.fields).encode())[1]
    if "the booking notification was accepted" not in page:
        fail("StayFinder's confirmation page doesn't say the notification was accepted")
    order_id = page.split("Order <strong>")[1].split("</strong>")[0]

    linked = find_booking(order_id)["click"]
    if linked is None:
        fail(f"booking {order_id} is not linked to a click")
    expect("click of the booking", linked["id"], subid)
    offer = linked["offer"]
    expect("offer of the click", offer["shown_id"], card["shown_id"])
    expect("user", offer["user_id"], USER["user_id"])
    expect("place", (offer["surface"], offer["vendor_domain"]), (surface, domain))
    return order_id


def click(card: dict, details: dict) -> tuple[int, str]:
    """Returns the status and the address we are redirected to."""
    status, _, location = request(f"{APP}/go/{card['shown_id']}?{urlencode(details)}")
    return status, location


class SearchForm(HTMLParser):
    """Collects the fields of the booking form."""

    def __init__(self) -> None:
        super().__init__()
        self.fields: dict = {}

    def handle_starttag(self, tag: str, attrs: list) -> None:
        if tag == "input":
            attributes = dict(attrs)
            self.fields[attributes["name"]] = attributes["value"]


# Reading and checking


def card_values(card: dict) -> dict:
    return {detail["name"]: detail["value"] for detail in card["details"]}


def check_weekend(details: dict, today: date) -> None:
    """Allows for the date changing between our clock and the server's, around midnight."""
    checkin, checkout = date.fromisoformat(details["checkin"]), date.fromisoformat(details["checkout"])
    expect("weekday of check-in", checkin.strftime("%A"), "Friday")
    expect("nights", (checkout - checkin).days, 2)
    if not 0 <= (checkin - today).days <= 8:
        fail(f"check-in {checkin} is not the next Friday after {today}")


def overview() -> dict:
    return get_json("/api/admin/overview")


def find_booking(order_id: str) -> dict:
    found = [row for row in overview()["bookings"]["rows"] if row["order_id"] == order_id]
    expect(f"bookings with order ID {order_id}", len(found), 1)
    return found[0]


def step(name: str) -> None:
    print(f"- {name}")


def expect(what: str, actual: object, expected: object) -> None:
    if actual != expected:
        fail(f"{what}: expected {expected!r}, got {actual!r}")


def fail(problem: str) -> None:
    sys.exit(f"End-to-end check failed: {problem}")


# HTTP


class NoRedirect(HTTPRedirectHandler):
    """Lets us look at a redirect instead of following it."""

    def redirect_request(self, *args: object) -> None:
        return None


opener = build_opener(NoRedirect)


def request(url: str, body: bytes | None = None, headers: dict | None = None) -> tuple[int, str, str]:
    """Returns the status, the body and the Location header. Sends a POST when there is a body."""
    try:
        reply = opener.open(Request(url, body, headers or {}), timeout=10)
    except HTTPError as error:  # urllib raises for every status but 2xx
        reply = error
    with reply:
        return reply.status, reply.read().decode(), reply.headers.get("Location", "")


def get_json(path: str) -> dict:
    return read_json(path, request(APP + path))


def post_json(path: str, body: dict) -> dict:
    headers = {"Content-Type": "application/json"}
    return read_json(path, request(APP + path, json.dumps(body).encode(), headers))


def read_json(path: str, reply: tuple[int, str, str]) -> dict:
    expect(f"status of {path}", reply[0], 200)
    return json.loads(reply[1])


if __name__ == "__main__":
    main()
