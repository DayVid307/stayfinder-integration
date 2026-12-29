# StayFinder affiliate integration

A mock AI browser that offers a hotel partner, StayFinder, in its chat and on hotel websites. A click goes through our server to StayFinder with a random ID. When StayFinder reports a booking with that ID, we link it back to the click and the offer.

StayFinder itself is a small fake, on its own port. Our server and the fake talk only over HTTP.

- [Run it](#run-it)
- [Walkthrough](#walkthrough)
- [From offer to recorded booking](#from-offer-to-recorded-booking)
- [Architecture](#architecture)
- [Main decisions](#main-decisions)
- [How we made sure it works](#how-we-made-sure-it-works)
- [What we'd do next](#what-wed-do-next)

## Run it

You need Docker with Compose. From the project folder:

```
docker compose up --build
```

Then open **http://localhost:3000** first. The admin page is at http://localhost:3000/admin, and StayFinder is on port 4000.

- To start again with no data: `docker compose down -v`, then the command above.
- If a port is taken: `APP_PORT=3600 FAKE_PORT=4600 docker compose up --build`, and use those ports below.

## Walkthrough

Steps 1 to 10 are the main flow and take about four minutes. You'll use the **main tab** (`localhost:3000`), the **admin tab**, and a new StayFinder tab for each offer you click. Dates in the offers depend on today's date.

**Book from the chat**

1. Open http://localhost:3000. You should see a mock browser with two sites, StayBook and Agodo, and the Assistant beside it.
2. In the Assistant, type `hotel in Rome next weekend for 2` and press Enter. You should see a "Hotels in Rome" card, filled in with 2 adults and the first Friday after today to that Sunday.
3. Click **Compare on StayFinder**. A StayFinder tab opens with "Hotel in Rome", a total of 275.00 EUR, and at the bottom `aff = AFF-7731` and a `subid`.
4. Click **Book**. You should see "Booking confirmed" and "the booking notification was accepted".
5. Go back to the main tab and click **Admin** at the top right. The admin tab opens. Under **Bookings** you should see the order, tagged "Linked". Its row shows the click, whose ID is the `subid` from step 3, and the offer: "Chat, stayfinder-hotels".

**Missing details**

6. In the main tab, click the example **hotel in Rome**. You should see a card with the city filled in, empty dates and adults, and a disabled button. Fill them in and the button works.

**Book from a website**

7. In the main tab, click **StayBook**. You should see its home page with a search form, already filled in. No popup appears, because you haven't searched for anything yet.
8. Click **Search**. The address in the mock browser now contains the trip. **Stay on StayBook and wait 5 seconds.** You should see a small popup at the top right, "Offer from your browser: Hotels in Rome". Leaving StayBook before that cancels the offer.
9. Click the popup, and a filled-in card opens. Click **Compare on StayFinder**, then **Book** in the StayFinder tab. The total is 412.50 EUR.
10. Go to the admin tab. It refreshes when you return to it, and has a **Refresh** button. You should see a second linked booking, from "Website staybook.example", and it counts under **Websites** in the performance table.

**The offer belongs to the site**

11. Back in the main tab, click the minus on the card. It shrinks back to the popup.
12. Press the mock browser's Back button once, to StayBook's home page. The popup is still there.
13. Press Back again, to "Where to next?". You left StayBook, so the popup disappears at once.
14. Click **StayBook**, then **Search**, and wait 5 seconds. This is a new visit, so a new popup appears.
15. Click the **X** on the popup. It disappears.
16. Press Back twice, to "Where to next?". Click **StayBook**, then **Search**, and wait 5 seconds. No popup appears, because you dismissed the offer on this site.
17. Press Back twice again. Click **Agodo**, then **Clear dates**, then **Search**, and wait 5 seconds. The popup "Hotels in São Paulo" appears, because a dismissal only counts for its own site. Click it: the card asks for the dates.

**Optional: a second search updates the offer**

18. Reload the whole page (`localhost:3000`), which clears everything. Open **Agodo** and click **Search**. Within 5 seconds, click **Clear dates**, then **Search** again.
19. When the 5 seconds from the first search are over, the popup "Hotels in São Paulo" appears. Click it: this time the card has the dates, because they were kept from the first search.

**What StayFinder can send us**, all in the admin tab

20. **The same notification again.** Under **Sent notifications**, find the row of the StayBook order (`amount: 412.50`) and click **Re-send**. You should see "Accepted (200)" at the top. The booking now says "Received 2 times", and there is still only one booking for that order.
21. **A conflict.** On the same row, click **Copy to form**. Change the amount to `999.00` and click **Send**. You should see "Accepted (200)". The booking keeps 412.50 and is tagged "Conflict", with the text `Later received amount "999.00", kept "412.50"`.
22. **A wrong signature.** In the form, set **Signature** to "Typed by hand" and click **Send**. You should see "Refused (403): Wrong signature". The bookings don't change.
23. **An unknown click.** Reload the admin page, which resets the form, and click **Send**. You should see a new booking, TEST-1, tagged "Not linked".

**Change the offer without a restart**

24. In `config/offers.yaml`, change `button: "Compare on StayFinder"` to `button: "See hotels"` and save. Wait 10 seconds. In the main tab, click an example. The new card's button says "See hotels".
25. In the same file, under `sites:`, change `enabled: true` to `enabled: false` and save. Wait 70 seconds, then reload the whole main page, so that no earlier dismissal is in the way. Open StayBook, click **Search** and wait 5 seconds. No popup appears.
26. Undo your two edits (with git: `git checkout config/offers.yaml`).

**Good to know**

- The server applies a config edit within about 10 seconds. The browser keeps its own list of sites for a minute, so a change to the sites can take about 70 seconds. An invalid edit is logged and the last good rules stay in use.
- A user sees an offer at most 20 times a day (`max_per_user_per_day`). Every popup counts, even if it isn't opened, and so does every card in the chat. Each visit to a site can use one. If you leave just as the timer ends, the offer can count without being seen.
- Reloading the main page creates a new user. It resets that limit and clears a running timer, the popup and the dismissals. The mock browser's own reload button clears nothing.
- The 5 seconds are `gather_info_seconds` in `config/offers.yaml`, set for each site.

## From offer to recorded booking

```mermaid
sequenceDiagram
    actor User
    participant Browser as Browser (our page)
    participant Server as Our server
    participant DB as Our database
    participant SF as StayFinder

    alt In the chat
        User->>Browser: Types a sentence
        Browser->>Server: Message
    else On a website
        User->>Browser: Searches on a listed site
        Browser->>Browser: Check the domain and the must_have details, start the timer
        User->>Browser: May search again on the same site
        Browser->>Browser: Keep the latest value of each detail
        Note over User,Browser: Leaving the site cancels everything
        Browser->>Server: When the timer ends: the site's domain and the details
    end
    Server->>Server: Check the current rules
    Server->>DB: Check limits, save the offer as shown
    Server-->>Browser: Offer card, shown in the chat or on that site
    User->>Server: Clicks the card: GET /go/{shown_id} (new tab)
    Server->>DB: Save the click with a random ID
    Server-->>User: 302 to StayFinder, subid = click ID
    User->>SF: Opens the filled-in search page and books
    SF->>Server: Booking notification with subid and signature
    Server->>Server: Check the signature
    Server->>DB: Save the booking, linked to the click
    Server-->>SF: 200, only after the booking is saved
    SF-->>User: Booking confirmed
    Note over Server,SF: Any other reply makes StayFinder send it again.<br/>A repeated order_id never creates a second booking.
```

### How a site is matched

A listed site isn't enough: on its home page we don't know yet what the user wants. So a search starts a timer, we collect details while it runs, and one offer appears on that site when it ends. It works like an ad on the site.

**What the timer is for.** It stands in for a user's session on a real site. People rarely search just once: they change the city, add dates or adjust the number of guests. The timer gives us time to gather that search information before we make one offer. We use 5 seconds so that you don't wait long. A real session lasts longer, so a real value would be longer too, such as a minute.

**Starting the timer.** Each time the address changes, the browser checks it. For example, on `https://www.staybook.example/search?city=Rome&from=2027-01-11&to=2027-01-14&guests=2`:

1. **Is this a listed site?** Only the domain, `www.staybook.example`, is compared with the domains in `config/offers.yaml`. Subdomains count. A site's name elsewhere in the address doesn't, so `news.example/staybook-review` starts nothing.
2. **Are the `must_have` details there?** The config names the URL parameters each site uses: here `city`, `from`, `to` and `guests`. It also says which details the offer can't do without. For StayFinder that is only the city.

If both are true, the timer runs for that site's `gather_info_seconds`. If several offers fit, the one with the highest `priority` gets the timer.

**While it runs.** Every search on the same site updates the details, and the latest value of each one wins. If the user searches for Rome with dates, then for Paris without dates, the offer is for Paris with the earlier dates. The user can change them in the card.

**When it ends.** The browser asks our server once. The browser's rules can be old by then, so the server checks the offer, the domain and the `must_have` details against its own, and drops unusable values, such as a past date. Then it checks the share of users and the daily limit. Only an offer that passes is saved as shown, credited to that site. The popup appears on whatever page of the site is open, and its card asks for any details that are still missing.

**One offer per visit.** A visit lasts until the address is no longer on that site or its subdomains. A visible offer doesn't change when the user searches again. If the server refuses or can't be reached, nothing more is asked during that visit.

**Leaving.** Going to another site or the new tab page removes the timer, the details and the popup at once. An answer that arrives later is ignored. Coming back starts from zero. Only a dismissal is remembered: that site then stays quiet until the real page is reloaded.

**Privacy.** Our server never receives the user's browsing history. If no timer starts, it isn't told about the visit. Otherwise it gets the user ID, the site's listed domain and the collected trip details, but never a full address.

## Architecture

```mermaid
---
config:
  flowchart:
    nodeSpacing: 20
    rankSpacing: 55
    wrappingWidth: 260
---
flowchart TB
    %% The order of the lines affects the layout. After moving one, check the picture.
    subgraph browser["USER'S BROWSER: our two pages, loaded from port 3000 (pages.py)"]
        browserWindow["<b>Main page: browser window</b><br/>opens the sample sites,<br/>matches their address here,<br/>shows the popup and card"]
        chat["<b>Main page: chat panel</b><br/>shows the offer card"]
        adminPage["<b>Admin page</b>"]
    end

    subgraph ours["OUR PRODUCT: port 3000"]
        env["<b>Environment<br/>variables</b><br/>addresses, secret,<br/>affiliate ID"]
        rules["<b>config/<br/>offers.yaml</b><br/>offer rules"]
        adminApi["<b>admin/</b><br/>performance,<br/>clicks, bookings"]
        db[("<b>Our database</b><br/>offers shown,<br/>clicks, bookings")]
        offers["<b>offers/</b><br/>matching, limits"]
        testTools["<b>test_tools/</b><br/>TEST-ONLY"]
        partners["<b>partners/</b><br/>clicks, notifications,<br/>one module per partner"]
    end

    subgraph tab["USER'S BROWSER: new tab"]
        sfPage["<b>StayFinder's pages</b><br/>search, confirmation"]
    end

    subgraph fake["STAYFINDER: port 4000"]
        sfDb[("<b>Its own database</b><br/>orders,<br/>sent notifications")]
        sfServer["<b>StayFinder's server</b><br/>TEST-ONLY fake:<br/>search, booking,<br/>notification sender"]
        sfEnv["<b>Its own environment<br/>variables</b><br/>notification URL, secret"]
    end

    %% Thin arrows: requests from the browser, and the redirect that answers one
    browserWindow -->|"asks for rules;<br/>sends a match"| offers
    chat -->|"1. offer click"| partners
    browserWindow -->|"1. offer click"| partners
    chat -->|"asks for examples;<br/>sends a message"| offers
    partners -->|"2. answers with<br/>a redirect"| sfPage
    sfPage -->|"3. search,<br/>then booking"| sfServer
    adminPage -->|"asks for<br/>overview"| adminApi
    adminPage -->|"list, re-send,<br/>custom values"| testTools

    %% Thick arrows: requests from server to server
    sfServer ==>|"4. booking<br/>notification"| partners
    testTools ==>|"list, re-send,<br/>custom values"| sfServer

    %% Dotted arrows: inside one side
    offers -.->|"reads<br/>rules"| rules
    offers -.->|"checks<br/>details"| partners
    offers -.->|"saves<br/>offers shown"| db
    partners -.->|"reads<br/>settings"| env
    partners -.->|"saves clicks,<br/>bookings"| db
    adminApi -.->|"reads all<br/>three tables"| db
    sfServer -.->|"reads<br/>settings"| sfEnv
    sfServer -.->|"saves orders,<br/>notifications"| sfDb
```

Thin arrows are requests from the browser, thick arrows go from server to server, and dotted arrows stay inside one side. Numbers 1 to 4 follow one booking. The [reading guide](docs/architecture-diagram.md) lists every request, and [architecture.md](docs/architecture.md) has the full contracts.

## Main decisions

| Decision | Why | Rejected |
| --- | --- | --- |
| Separate tables for offers shown, clicks and bookings | An offer can get several clicks, and a click several bookings | One wide table |
| Reply 200 only after the booking is saved, in one request | It's one quick write, and StayFinder's retry covers a failure | A queue and a worker: more parts, and no help with lost notifications |
| The first values for an `order_id` win, and a conflict is shown | A changed amount should be looked at, not applied silently | Overwriting with the newest |
| A signed booking with an unknown `subid` is saved as "Not linked" | The signature proves it's real, so it shouldn't be lost | Refusing it |
| Offer rules in a YAML file, read again every 10 seconds | The product team changes offers without code or a restart | Rules in the database: needs an admin screen |
| Offers are general, with one code module per partner | Links, signatures and rules differ per partner. A new site needs only config | Hardcoding StayFinder, or a full rules engine |
| Sites are matched in the browser, by full domain | Keeps browsing history private | Matching on the server, or searching for a site's name anywhere in the URL |
| A search with the `must_have` details starts a timer, and one offer appears when it ends | It collects more details and asks the server once, instead of a new offer for every search | An offer for each search, which is how it worked before. Showing it as soon as every detail is known: faster, but leaves no time to refine the search |
| The website offer belongs to one visit to one site, and leaving wipes it | It appears where it's relevant, never mixes details from two sites, and it's clear which site gets the credit | An offer that follows the user across sites, which is how it worked before |
| A dismissed site stays quiet until the page is reloaded | Otherwise leaving and coming back would bring back an offer the user closed | Forgetting the dismissal with the rest of the visit |
| Chat matches listed sentences | Stands in for an AI's structured answer, which the brief doesn't require | Reading cities and dates from any text |
| Missing details are asked for in the card | StayFinder needs all of them, and guesses are often wrong | Default values, or no offer |
| React with Mantine for the pages | The open site, popup, collapsible chat and conversation are state that several parts share | Plain TypeScript, where we started: the mock browser outgrew it |
| SQLite, and both servers in one container | One command and nothing else to set up | PostgreSQL and separate services: closer to production, but more to run |

A new partner needs config, one module, a line in `partners/registry.py`, and its own settings such as a secret.

All decisions and their costs are in [design-decisions.md](docs/design-decisions.md).

## How we made sure it works

- **Backend and frontend tests** cover the rules and the failure cases: every kind of notification, two identical notifications at the same moment, limits under simultaneous requests, broken config files, and dates around New Year and leap days.
- **A test of the running container** books from the chat and from both websites, using the real `config/offers.yaml`, and follows each booking to its click and offer. It also checks a re-send, a conflict, a wrong signature, config edits without a restart, that data survives a restart, and that an invalid offers file stops the app with a clear message. It also checks that a site's home page gets no offer, and that a search with only a city does. It calls the servers over HTTP and doesn't run the page's own code. The timer is part of the page, so the frontend tests cover it, with a fake clock.
- **CI** runs all of this, plus lint and type checks, on every pull request.
- **The walkthrough above** was followed in the Chromium browser built into the Claude desktop app, against the running container. Some steps were clicked by a temporary script, which isn't part of the project.

To run the checks yourself: `make smoke` tests the container (needs Docker and `python3`). `make setup`, then `make check`, runs everything else (needs Python 3.12 and Node 22).

**Not checked:** Safari, Firefox, screen readers, Docker Desktop and Windows. It was run on a Mac with Colima, and on Linux in CI.

## What we'd do next

- **Find lost notifications.** Compare our bookings with a report from StayFinder, because we can't tell that one never arrived.
- **Protect the server.** A login for the admin page, and a request size limit at a proxy. For now, Docker opens the ports only to your own computer.
- **Scale the database.** Move to PostgreSQL first. Then lock per user for the daily limit instead of the whole database, and later split `offers_shown` and `clicks` by date. Bookings already find their click by its primary key.
- **Scale the rules.** With several servers, move the offer rules to the database. Send the browser a smaller site list once there are many sites.
- **Improve the offer.** Replace the listed sentences with an AI that returns the same details. Tell products on the same site apart by the values of URL parameters, such as `category=shoes`. Record when a popup is opened. Hide a site's offer if the chat already shows the same one.

**Left out on purpose:** a real browser extension, a real AI, and automatic retries in the fake (the Re-send button does that).

**Assumed:**

- Each site's addresses stay stable and hold at least the `must_have` details as URL parameters, like `?city=Rome`. If a listed site puts the city in the path, like `/rome/2027-01-11`, no timer starts.
- Users stay on a site long enough for the timer. **A user who compares sites and leaves before it ends gets no offer, although they may want one most.** We use 5 seconds for the demo. A longer real value, such as a minute, collects more details but loses more of these users.
- Each site sells one kind of product. If several offers fit the same search, priority decides, not the product.
