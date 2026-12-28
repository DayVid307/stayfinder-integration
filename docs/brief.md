# Assignment brief (condensed)

Condensed from the assignment PDF, which stays out of git. The partner contract below is complete.

## Goal

1. Offer StayFinder at the right moment, in chat, on websites or both, and measure how well the offer performs.
2. Send the user to StayFinder prefilled, so each booking ties back to its offer click.
3. Track the bookings StayFinder reports.

Treat it as production code. Hardening that isn't built can go under "what you'd do next".

## Our product

- Every request carries an opaque `user_id` (string) and a `conversation_id`.
- Users are not signed in on partner sites.
- The side panel is about 380px wide. It can call our backend and open links in a new tab.
- Users won't always give every detail.
- The product team must be able to change the offer without a code change: when, where, to what share of users, how often. A config file is fine.

## Partner contract (fixed)

**Search link.** All parameters are required and URL-encoded:

```
https://www.stayfinder.example/search?dest=<city>&checkin=YYYY-MM-DD&checkout=YYYY-MM-DD&adults=<n>&aff=<affiliate_id>&subid=<your_value>
```

- `aff` is `AFF-7731`.
- `subid` is any value up to 64 characters; longer is cut off. It comes back with every booking.

**Booking notification**, called by StayFinder's server:

```
GET <your_url>?subid=&order_id=&amount=&currency=&sig=
sig = lowercase hex of HMAC_SHA256(secret, "<subid>|<order_id>|<amount>|<currency>")
secret = "sf_test_secret_123"   (a test value)
```

- `amount` is a decimal string such as `412.50`. Sign the URL-decoded values as strings, without reformatting.
- `currency` is an ISO code.
- Reply 200 once received. Any other response makes StayFinder send it again, up to 5 more times, possibly minutes later.
- Some notifications never arrive.

## Deliverables

Runs with one command, ideally `docker compose up`, from an empty state.

1. The backend.
2. A mock product with a chat panel: typing "hotel in Rome next weekend for 2" shows the offer. Optionally, a sample web page with the on-site offer.
3. A fake StayFinder on a different port, with its base URL in config. It lets the reviewer book, notifies our backend at a configured URL, re-sends any notification, and sends one with any chosen values.
4. A view of the clicks, the bookings and how they link.

The README needs:

- what to open first, how to run it, and a walkthrough ("open X, type Y, click Z, you should see W")
- a sequence diagram from offer to recorded booking
- an architecture diagram
- main decisions and rejected alternatives
- how we made sure it works
- what we'd do next and what was left out
