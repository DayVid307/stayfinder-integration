# Architecture and contracts

The contract between tasks. Builders may choose anything not written here. Changing something written here needs the coordinator's approval first.

## Layout

```
backend/
  run.py                starts and stops both servers; the only production file that imports both packages
  app/                  our product's backend (port 3000)
    server.py           creates the app and includes every route
    settings.py         environment variables
    services.py         what every route receives: settings, database, HTTP client, partners
    db.py               SQLite connection and schema
    pages.py            the built pages and the health check
    clock.py, ids.py    UTC times; random IDs
    offers/             offer models, config loading, matching, limits, routes
    partners/           partner interface, one module per partner, click and notification routes
    admin/              data for the admin page
    test_tools/         test-only: relays re-send and custom notifications to the fake
  fake_stayfinder/      the fake partner (port 4000); own storage, no imports from app
  tests/
frontend/               React and TypeScript, built into static files served on port 3000
  src/browser/          mock browser window: tab, address bar, collapsible assistant
  src/chat/             chat panel
  src/sites/            sample sites, address matching, offer popup
  src/admin/            admin page
  src/shared/           used by more than one page: theme, API calls, offer card, small helpers
config/offers.yaml      offer rules, edited by the product team
scripts/docker_smoke.sh checks the Docker setup, then runs end_to_end.py
scripts/end_to_end.py   books from a chat offer and a website offer in the running container
Makefile                setup, check, run, smoke
docs/
```

Python 3.12, FastAPI, pytest, ruff. React with Mantine, bundled with esbuild, type-checked with `tsc`, tested with vitest.

Both servers share one event loop. HTTP calls between them must be async, and must not run while a database write is open. If either server stops unexpectedly, the whole process exits with an error.

Database work goes through `db.read` and `db.write`, which run a normal function in a worker thread inside one transaction. A write takes the lock before it reads, so "check, then insert" is safe.

Request logs contain only method, path and status. Query strings carry signatures and user details.

## Pages

| Address | Page |
| --- | --- |
| `:3000/` | The mock browser: a window with an address bar and the sample sites, the collapsible chat panel beside it, and a link to admin |
| `:3000/admin` | Data and StayFinder controls |
| `:4000/search` | Fake StayFinder |

## Our API (port 3000)

| Route | Purpose |
| --- | --- |
| `GET /healthz` | 200 when ready |
| `GET /api/chat/suggestions` | `{sentences: string[]}` from enabled chat offers |
| `POST /api/chat` | `{user_id, conversation_id, message}` → `{reply, offer: Card or null}` |
| `GET /api/site-rules` | `{offers: [{offer_id, priority, must_have, vendors: [{domain, gather_info_seconds, fields}]}]}`, enabled site offers only |
| `POST /api/offers/site` | `{user_id, conversation_id, offer_id, domain, details}` → `{offer: Card or null}` |
| `GET /go/{shown_id}?<detail>=<value>` | Validates, saves a click, replies 302 to the partner |
| `GET /partners/{partner}/notification` | Receives booking notifications |
| `GET /api/admin/overview` | `{performance, clicks, bookings}` |
| `GET /api/test-tools/notifications` | Notifications the fake has sent |
| `POST /api/test-tools/notifications` | Send one with custom values |
| `POST /api/test-tools/notifications/{id}/resend` | Send one again |

Size limits, in characters: `user_id` and `conversation_id` 1 to 128, `message` 1 to 2000, `offer_id` up to 100, `domain` up to 253, and `details` up to 20 entries with values up to 200. Anything else gets a 422.

`Card`:

```json
{
  "shown_id": "…", "offer_id": "stayfinder-hotels",
  "title": "Hotels in Rome", "button": "Compare on StayFinder",
  "details": [{"name": "dest", "label": "City", "type": "text", "required": true, "value": "Rome"}]
}
```

- `value` is `null` when missing. The card asks for it and enables the button only when required details are filled.
- Filled details stay editable, because prepared dates are only a guess. The title doesn't change while the user types.
- The card checks only the type and that required details are filled. If the partner's rules refuse the click, the new tab shows the 400 page and the card is still there to correct.
- If a title placeholder has no value, use "your " plus the lowercase label: "Hotels in your city".
- The button is a normal link to `/go/{shown_id}` that opens a new tab, with every detail in the query string.

**Detail values are always strings**, in the API, the code and the stored JSON: dates as `YYYY-MM-DD`, numbers as `"2"`.

**User and conversation IDs.** The page makes both on every load, and the chat and the sites share the user ID. A site offer gets its own conversation ID when its timer ends, because no chat is involved.

## Offer behavior

- **Chat matching** ignores case, surrounding spaces and repeated spaces. It sits behind one function, so an AI can replace it.
- **Domain matching:** the host equals the listed domain or is a subdomain of it. `notstaybook.example` does not match `staybook.example`. This rule runs in the browser only.
- **Site privacy:** the browser sends the matched domain and mapped details, never the full address. `domain` is the listed domain exactly as `/api/site-rules` gave it, not the page's host. The backend checks it again against the current rules, and replies with no offer if anything no longer matches.
- **Several matches:** the highest `priority` that passes its limits wins. In chat the backend picks it. On sites the highest `priority` match gets the timer. If the backend refuses that offer, no other is tried.
- **One match per offer on sites:** if two of an offer's listed domains fit the address, the first one listed is used.
- **Missing site details:** a URL parameter that is absent, empty or repeated is left out. If the detail is listed in the offer's `must_have`, that address can't start the timer. Other details still missing when the timer ends are asked for in the card.
- **`must_have`** (`show_on.sites.must_have` in the offers file) lists the details an address needs to start the offer's timer. For StayFinder it is `[dest]`. It must name at least one detail, and every listed vendor must map each of them to a URL parameter. Otherwise the file is invalid. It is separate from a detail's `required`, which is about the click, and doesn't apply to chat.
- **`must_have` is checked twice:** in the browser before any offer request, and again in the backend after unusable values are dropped. If one is missing there, the reply is no offer and nothing is recorded as shown.
- **The site offer belongs to one visit to one listed site.** A visit lasts while the address stays on the same listed domain, subdomains included. The home page is part of it. If a subdomain is also listed separately, it still counts as part of the parent's visit.
  - **Start:** an address change on the site whose address has the `must_have` details, while this visit has no timer and no offer yet. The timer runs for that vendor's `gather_info_seconds`. The browser keeps the rules it started with until the timer ends, and the backend checks the current ones.
  - **While it runs:** every address change on the same site updates the details, keeping the latest value of each. A detail missing from the new address keeps its earlier value. Other offers are ignored.
  - **End:** the browser asks the backend once, with the gathered details. The popup appears on whatever page of the site is open.
  - **One offer per visit:** a visible offer stays unchanged when the user searches again. After a refusal or a failed request, nothing more is asked during this visit.
  - **Leaving:** an address outside the site, including another listed site and the new tab page, wipes the timer, the details and the popup at once, without waiting for the site rules. An answer that arrives later is ignored, although the backend has already counted the offer as shown. Coming back starts a new visit from zero.
- **A dismissed site stays quiet** for every offer until the real page is reloaded, also after leaving and coming back. Other listed sites aren't affected. This is the only thing that leaving doesn't wipe.
- **Reloading the real page** clears everything, including dismissals. The mock browser's own reload button stays on the same site, so it wipes nothing. Opening StayFinder in its own tab isn't leaving. Chat offers are separate.
- **Address changes are handled in order,** so a search made while the rules are still loading isn't lost.
- **`gather_info_seconds`** (per vendor in the offers file) is a whole number from 1 to 3600. The upper limit catches milliseconds entered by mistake. The shipped file uses 15, so a reviewer doesn't wait long.
- **Searching again with nothing changed** adds no history entry.
- **If the site rules can't be fetched,** that address change starts no timer. The next one tries again.
- **On a site, the card starts as a small popup** drawn by the browser window over the page. Clicking it opens the card. Closing the card shrinks it back to the popup. The popup has its own dismiss button, with a different icon, and stays with the same details until it is dismissed or the user leaves the site, including after a click to the partner. The backend records the offer as shown when it returns the card, so opening the popup sends nothing.
- **A failed offer request** never affects the vendor's page.
- **The browser keeps the site rules for 60 seconds** in `localStorage`. After an edit, the backend applies it within about 10 seconds, and the browser's own list catches up within about 70.
- **`share_of_users`:** a stable hash of offer ID and user ID, so a user's answer doesn't change between requests.
- **`max_per_user_per_day`** counts offers shown, across chat and sites, per UTC day.
- **Limits apply when showing.** A card already shown stays clickable, even if the offer is then disabled.
- **Prepared or vendor details that fail validation** (such as a past date) are treated as missing, so the card asks for them.
- **An invalid click** (an unknown `shown_id`, or a missing, unusable, repeated or unknown detail) gets a short 400 page and saves nothing. If saving a click fails, the user gets a 500 and isn't redirected, because the booking could never be linked.
- **Every click gets its own ID,** so the redirect is sent with `Cache-Control: no-store`.
- **Config reload:** a request re-reads the file if 10 seconds have passed since the last check. An invalid edit keeps the last good version and logs an error. So does a file that is missing or empty for a moment during a save, which happens with Docker on a Mac. At startup, an invalid file stops the app.

## Partner module

Each module provides these (the design decisions call them `buildLink` and `readNotification`; the Python code uses snake_case):

- `detail_names` lists the details its link needs. An offer for this partner must list exactly these, each with `required: true`. Otherwise the offers file is invalid, because every click would fail
- `build_link(details, subid)` returns the partner URL
- `read_notification(query)` checks the signature and returns `subid`, `order_id`, `amount`, `currency`
- `validate(details)` returns problems by detail name, including missing details and names it doesn't know. Its messages are fixed text, safe to show and log. It accepts any text and never raises. It names only the details to ask for again, because the card clears each one

StayFinder rules: checkout after check-in, adults 1 to 99, city at most 100 characters, check-in not in the past. Allow one day of slack on "past", because the server runs in UTC and users don't.

## Notifications

| Case | Saved | Reply |
| --- | --- | --- |
| Valid, new `order_id` | New booking, linked to its click | 200 |
| Valid, unknown `subid` | New booking, "not linked" | 200 |
| Same `order_id`, same values | `times_received` goes up | 200 |
| Same `order_id`, different values | First values kept, conflict recorded, warning logged. `times_received` doesn't change | 200 |
| Wrong signature | Nothing, warning logged | 403 |
| Missing or empty `order_id`, or a missing or repeated parameter | Nothing | 400 |
| Unknown partner in the address | Nothing | 404 |
| Database failure | Nothing | 500, so StayFinder retries |

- Compare signatures in constant time.
- Never log the secret or the expected signature.
- An unusual but correctly signed `amount` is saved as received.
- One click can have several bookings.
- "Different values" compares `subid`, `amount` and `currency` as exact text. `last_conflict` holds those three from the latest conflicting notification, plus `received_at`.

## Tables

All times are UTC.

| Table | Columns |
| --- | --- |
| `offers_shown` | `id`, `offer_id`, `partner`, `surface` (`chat` or `site`), `vendor_domain`, `user_id`, `conversation_id`, `details` (JSON), `created_at` |
| `clicks` | `id` (random, sent as `subid`), `shown_id`, `details` (JSON), `created_at` |
| `bookings` | `id`, `partner`, `order_id`, `subid` (as received), `click_id` (null if not linked), `amount` (text), `currency`, `received_at`, `times_received`, `last_conflict` (JSON or null). Unique on `partner` + `order_id` |

The database enforces uniqueness, so simultaneous retries can't create two bookings.

Performance per surface: offers shown, offers clicked (distinct `shown_id`), bookings, click rate (offers clicked / shown), booking rate (offers clicked that led to at least one booking / offers clicked). A rate with nothing to divide by shows as a dash. Unlinked bookings are counted separately.

## Admin data

`GET /api/admin/overview` returns:

- `performance`: `chat` and `site`, each with `shown`, `clicked`, `bookings`, `click_rate` and `booking_rate` (fractions, or `null` when there is nothing to divide by), plus `unlinked_bookings`
- `clicks`: `total` and `rows`, the newest 100, each with its `offer`
- `bookings`: `total`, `repeated`, `conflicts` and `rows`, the newest 100, each with its `click` and that click's `offer`, or `click: null` if not linked

Counts always cover everything, not only the rows returned. Each offer includes its user ID, so a booking can be followed back to the user. Conversation IDs are left out.

The test-tool routes pass JSON to the fake unchanged, and pass back its 200, 404 and 422 replies. If the fake can't be reached or answers anything else, they reply 502 with `{"detail": "…"}`. They wait up to 8 seconds for an answer: longer than the fake's own 5, and shorter than the browser's 10.

## Fake StayFinder (port 4000)

| Route | Purpose |
| --- | --- |
| `GET /healthz` | 200 when ready |
| `GET /search` | Prefilled page with a book button; 400 if a parameter is missing or unusable. Accepts past dates and any `aff` |
| `POST /book` | Saves the order, sends the notification, shows a confirmation |
| `GET /api/notifications` | Every notification sent, with values, target and response |
| `POST /api/notifications` | Sends custom `subid`, `order_id`, `amount`, `currency`. `sig` is computed unless given, so a bad signature can be tested |
| `POST /api/notifications/{id}/resend` | Sends the same values again |

It cuts the link's `subid` to 64 characters and doesn't retry by itself. A failed send still shows the booking as confirmed, and is recorded as failed. A double click or refresh on the same search page never books twice.

`GET /api/notifications` returns `{"notifications": [entry, ...]}`, newest first. Both POST routes return the new entry, and reply 200 once the attempt is recorded, even if our backend refused it. An `entry`:

```json
{"id": 2, "resend_of": 1,
 "subid": "k3J…", "order_id": "SF-9f2c41ab07de", "amount": "275.00", "currency": "EUR", "sig": "e766…",
 "target": "http://localhost:3000/partners/stayfinder/notification",
 "created_at": "2026-12-28T10:15:00.000000Z",
 "status_code": 200, "response_body": "…", "error": null}
```

- One entry is one attempt. A re-send adds an entry, copies the values and `sig` exactly, and sets `resend_of`.
- `status_code` 200 means accepted. `error` is set when no answer came. If both are null, there is no result yet.
- Custom values go out as typed. The four values must be in the JSON; `null` leaves that parameter out of the request, and `""` sends it empty.
- Every value, including `response_body`, is untrusted text. Never insert it as HTML.

Its own tables are `orders` and `notifications`.

## Settings

| Variable | Default |
| --- | --- |
| `HOST` | `127.0.0.1`; compose sets `0.0.0.0` inside the container |
| `APP_PORT` | `3000` |
| `FAKE_PORT` | `4000` |
| `STAYFINDER_BASE_URL` | `http://localhost:4000` (opened by the browser) |
| `STAYFINDER_CONTROL_URL` | `http://localhost:4000` (called by our server for test tools) |
| `STAYFINDER_AFFILIATE_ID` | `AFF-7731` |
| `STAYFINDER_SECRET` | none; compose sets the test value |
| `DATABASE_PATH` | `data/app.db` |
| `OFFERS_FILE` | `config/offers.yaml` |
| `FAKE_NOTIFICATION_URL` | `http://localhost:3000/partners/stayfinder/notification` |
| `FAKE_SECRET` | none; compose sets the test value |
| `FAKE_DATABASE_PATH` | `data/fake_stayfinder.db` |
