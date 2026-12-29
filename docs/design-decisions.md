# StayFinder integration: design decisions

Dec 27, 2026 · @David

This records each decision made so far for the home assignment, why it was made, and what was rejected. It can feed the README section “your main decisions and the alternatives you rejected”.

## The flow in short

1. The user types in the chat panel or searches on a vendor’s site. In chat the offer appears at once. After a search it appears on that site when a short timer ends.
2. The user clicks it. Our backend saves the click with a random ID and redirects to StayFinder with that ID as `subid`.
3. The user books. StayFinder’s server calls our backend with the same `subid`, and we link the booking to the click.

## Decided

### Structure

**One app on two ports.** Port 3000 serves the mock product and our backend. Port 4000 serves the fake StayFinder.

- Why: the brief allows one app, and it is one thing to build and start. The fake must be on a different port.
- Rejected: two separate services. Cleaner separation, but a second container.
- Cost: both sides start and stop together, unlike a real partner.

**StayFinder never accesses our database.** The two sides talk only over HTTP, and the fake keeps its own storage for orders and sent notifications.

- Why: a real partner would never have access to our data.
- Rejected: letting the fake call our code directly. Shorter, but it would not test the integration.

### Admin page

**One admin page, served from port 3000.** It shows our clicks and bookings, plus the StayFinder controls. Our backend asks the fake for its sent notifications over HTTP.

- Why: the reviewer re-sends a notification and sees the result in one place.
- Rejected: one page on port 4000, which would hand our data to the partner. Two pages, which separate the sides better but make the reviewer switch tabs.
- Cost: our app holds some test-only code. Keep it in its own folder.

**A list of sent notifications, each with a re-send button.** The page also has a form for sending custom values.

- Why: the brief asks to re-send any notification.
- Rejected: typing an order number, or a button only on the confirmation page.

### Offers

**A general offer, not a hotel offer.** Each offer lists the details it needs, so the shared code never mentions cities or dates by name. Only the StayFinder offer is built.

- Why: later offers, such as shoes, can use the same mechanism.
- Rejected: hardcoding StayFinder, which means a rewrite for the next partner. A full rules engine, which is too much for one partner.
- Cost: offer details are stored as JSON, so searching by one detail is harder.

**One code module per partner.** It has three functions: `buildLink`, `readNotification` and `validate`.

- Why: link formats, signatures and rules such as “checkout after check-in” differ per partner. A new site needs only config. A new partner needs config, one module, a line in `partners/registry.py`, and its own settings such as a secret.
- Rejected: putting partner logic in config, where signature checks are hard to express.

**The agreed schema.** An offer has `id`, `enabled`, `partner`, `priority`, `details`, `show_on`, `card` and `limits`. The full version is in the project file `config/offers.yaml`.

- Each detail has a `label`, used when the card asks for it.
- Chat and sites each have their own `enabled` switch.
- `limits` holds `share_of_users` and `max_per_user_per_day`.

### Offers in the chat

**Listed sentences with prepared details.** The field `simple_sentence_match` holds each sentence and the details that go with it.

- Why: it stands in for an AI’s structured output, and the brief says no real AI is needed.
- Rejected: small functions that read cities and dates from any text, which is more code. Real AI, which is not required.
- Cost: only listed sentences produce an offer.

**Weekend dates are worked out when the app runs.** `next_weekend_start` is the first Friday after today, and `next_weekend_end` is two days later. They work for any detail of type `date`.

- Why: the brief’s example keeps working whenever the reviewer runs it.
- Rejected: fixed dates, which would be in the past after 1 January 2027.

**Missing details are asked for in the card.** An incomplete sentence, “hotel in Rome”, is included to show this.

- Why: StayFinder requires every parameter, and users will not always give them all.
- Rejected: filling in defaults, which are often wrong. Showing no offer, which loses the user.

### Offers on websites

**Sample vendor pages are included.** They are optional in the brief. They open inside the mock browser window, next to the chat, so the conversation stays. StayFinder opens in a real new tab.

- The window looks like a browser: a tab, navigation buttons and an address bar showing the site's pretend address.
- The browser window reads that address and shows the offer itself, as the real product would. The site's page knows nothing about it.
- Replaced: separate vendor pages with our script on them, first in new tabs and then in a frame.
- Rejected: a real extension, which the reviewer would have to install by hand.

**The config lists the vendor domains where the offer appears.** Full domains are compared, not words found anywhere in the URL.

- Why: the product team controls where offers appear, and a word like “booking” also turns up in unrelated addresses.
- Two mock vendors, StayBook and Agodo, both listed. Their URLs use different names for the same details, which shows the mapping.
- An unlisted third site, TripNest, was dropped: two examples are enough. Automated tests cover sites that aren't listed, and removing a vendor from the config shows it live.

**A search starts a timer, and one offer appears on that site when it ends.** The timer starts when a listed site's address has the details the offer lists as `must_have`. For StayFinder that is the city. Until it ends, each search on the same site updates the details. The offer appears on any page of that site, and leaving the site wipes the timer, the details and the offer.

- Why: it works like an ad on the site, so it appears where it is relevant. Details from two sites are never mixed, and the site that gets the credit is always clear. Waiting collects more details, avoids a new offer on every search, and asks the backend only once.
- Each vendor sets its own `gather_info_seconds`. The timer stands in for a session on the site, in which the user refines their search. We ship 5 seconds so that the reviewer doesn't wait. A longer value collects more, but more users leave before it ends.
- Dates and adults are optional, and the card asks for them. The latest value of each detail wins, so Paris may appear with the dates of an earlier Rome search. The user can edit them in the card.
- One offer per visit. If two offers match, the higher priority gets the timer. A visible offer doesn't change when the user searches again.
- A dismissal is remembered for that site until the page is reloaded. Otherwise leaving and coming back would bring the offer back.
- Cost: a user who compares sites and leaves before the timer ends gets no offer, although they may want one most. Each visit can show an offer, so the daily limit is used faster.
- Replaced: an offer that followed the user across the whole browser and mixed details from several sites. Before that, an offer for the current address, asked for again whenever the search changed. First, the domain alone, which showed offers on a home page.
- Rejected: starting the timer on arrival, because it could end with nothing to offer. Requiring every detail, which loses users who search without dates. Showing the offer as soon as every detail is known, which is faster but gives the user no time to refine the search.
- Assumption for the README: one product per site. Telling products apart would also need checks on parameter values.
- The sample sites open on a home page with a clean address, and their search form changes it.

**Matching happens in the browser.** Our backend is called only after a match.

- Why: the server never receives the user’s browsing history.
- Rejected: matching on the server, which needs every visited address.

**Details are read from the vendor’s URL.** Each vendor’s own field names are mapped in the config.

- Rejected: regular expressions, which are easy to break in a config file. Separate code per vendor, which needs a developer each time.
- Assumption for the README: vendors’ URL formats are stable and contain at least the `must_have` details.

**Sample pages have pretend addresses.** Everything really runs on `localhost`, so the browser window matches against an address such as `https://www.staybook.example/search?...`.

**On a website, the offer starts as a small popup.** It opens into the full card only when the user clicks it.

- Why: the user came for the site, so the offer shouldn't cover it uninvited. In chat the card appears directly, because the user asked.
- It counts as shown when the popup appears. The backend must check the limits before anything appears, and one count per popup keeps chat and websites comparable.
- Cost: we don't record how many popups were opened. That would need another event and column.

### Configuration

**Two places for settings.** Environment variables hold the addresses, the secret and the affiliate ID. A separate file holds the offer rules.

- Why: the product team should not have to touch technical settings.
- Rejected: one file for everything.

**Offer rules stay in a file and refresh by TTL.** The backend re-reads the file about every 10 seconds, and the browser refreshes its list about every 60 seconds.

- If an edit is invalid, the backend keeps the last good version. At startup, it refuses to start.
- The backend has the final say on limits, so an old browser list is safe.
- Rejected: restarting to apply changes. Rules in the database, which would need an admin screen or SQL. Fetching the list on every page visit.

### Mock product

**A web page with a chat panel about 380px wide.**

- Why: the reviewer runs one command and opens an address. The brief says it need not look like a real extension.
- Rejected: a real extension, which is more realistic but must be installed by hand.

### Notifications and storage

**Each notification is checked, saved and answered in one request.** The backend replies 200 only after the booking is saved. A repeated `order_id` never creates a second booking.

- Why: it is one quick database write, and if saving fails, StayFinder’s retry is the safety net.
- Rejected: a queue with a separate worker. It suits slow work or high volume, and it would not recover lost notifications.

**The database is SQLite.**

- Why: it is a single file, so everything runs in one container.
- Rejected: Postgres, which is closer to a typical production setup but needs a second container. Memory only, which loses every booking on restart.
- Cost: it handles one write at a time, which would limit running many copies of the app.

**A genuine booking with an unknown `subid` is saved as “not linked”.** The backend replies 200.

- Why: the signature proves it came from StayFinder, so it should be investigated, not lost.
- Rejected: refusing it, which loses the record once StayFinder’s retries run out.

**The fake does not retry automatically.** The reviewer uses the re-send button to simulate a retry.

- Why: the brief describes retries as partner behavior and does not list them among the fake’s jobs.
- Rejected: automatic retries, which are more code. With one app, stopping the backend also stops the fake, so recovery is hard to show.

### Users and languages

**The chat page creates a new user ID and conversation ID each time it opens.** Offers on the sample sites use the same user ID.

- Why: a refresh acts as a new user, so no extra buttons are needed. Sharing the ID lets limits count chat and websites together.
- Rejected: hardcoded IDs, which make per-user limits impossible to show. A login and user database, because the brief says each request already carries the IDs.
- Cost: a refresh also resets the daily limit. The real product would send a stable user ID.

**TypeScript for the frontend, Python for the backend.** The fake StayFinder is also written in Python.

- Rejected: TypeScript everywhere, which would mean one language. C# with .NET.
- Cost: two languages, and a build step in Docker for the frontend.
- Watch out: both ports share one process, so the fake’s call to our backend must not block it.

**The backend framework is FastAPI.**

- Why: it checks incoming data and generates an API documentation page.
- Rejected: Flask, where those checks are written by hand. Django, which includes a lot this project does not need.

**The frontend uses React, with Mantine as the UI theme.**

- Why: the mock browser has state that several parts share: the open site, the popup, the collapsible chat and the conversation. Mantine gives a consistent look and accessible controls without writing much CSS.
- Replaced: plain TypeScript, chosen first because a chat box, a card and two tables left little to manage. The browser window changed that.
- Rejected: Tailwind with copied components, which adds many files to explain. A state library or router, which this size doesn't need.
- Cost: more dependencies and a larger download.

**Chat sentences are matched on the backend.** The code sits behind one function, so an AI could replace it later.

- Why: the assistant has to receive the message anyway, so nothing extra is revealed.
- Rejected: matching in the browser, as for websites.

**The chat shows the listed sentences as clickable suggestions.**

- Why: the reviewer can see what the mock understands.
- Rejected: leaving them out, which makes an unlisted sentence look like a bug.

## Decided on Dec 28

**Three tables: offers shown, clicks, bookings.** Rejected: one wide table.

**The same `order_id` arriving with different values keeps the first.** We log a warning, reply 200, and show the conflict on the admin page.

- Rejected: overwriting with the newest.

**Performance is shown as counts and rates.** Shown, clicked, booked, click rate and booking rate, for chat and websites separately.

- Rejected: raw tables only.

## For “what you’d do next”

- Compare bookings with a partner report, because lost notifications cannot be recovered from our side.
- Replace sentence matching with an AI that returns the same details.
- Support vendors that put the details in the URL path.
- Move offer rules to the database if there are several servers or an admin screen.
