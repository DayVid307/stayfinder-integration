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

Steps 1 to 5 are the main flow and take about two minutes. You'll use the **main tab** (`localhost:3000`), the **admin tab**, and a new StayFinder tab for each offer you click. Dates in the offers depend on today's date.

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
8. Click **Search**. The address in the mock browser now contains the trip, and you should see a small popup, "Offer from your browser: Hotels in Rome". Click it, and a filled-in card opens.
9. Click **Compare on StayFinder**, then **Book** in the StayFinder tab. The total is 412.50 EUR.
10. Go to the admin tab. It refreshes when you return to it, and has a **Refresh** button. You should see a second linked booking, from "Website staybook.example", and it counts under **Websites** in the performance table.
11. Back in the main tab, close the offer card and click **Clear dates** in StayBook's form, then **Search**. You should see a new popup. Its card has the city and the adults, and asks for the dates. The mock browser's Back button returns to the first search, and then to the home page, where the popup disappears.

    Agodo works the same way, with São Paulo and other parameter names in its address.

**What StayFinder can send us**, all in the admin tab

12. **The same notification again.** Under **Sent notifications**, find the row of the StayBook order (`amount: 412.50`) and click **Re-send**. You should see "Accepted (200)" at the top. The booking now says "Received 2 times", and there is still only one booking for that order.
13. **A conflict.** On the same row, click **Copy to form**. Change the amount to `999.00` and click **Send**. You should see "Accepted (200)". The booking keeps 412.50 and is tagged "Conflict", with the text `Later received amount "999.00", kept "412.50"`.
14. **A wrong signature.** In the form, set **Signature** to "Typed by hand" and click **Send**. You should see "Refused (403): Wrong signature". The bookings don't change.
15. **An unknown click.** Reload the admin page, which resets the form, and click **Send**. You should see a new booking, TEST-1, tagged "Not linked".

**Change the offer without a restart**

16. In `config/offers.yaml`, change `button: "Compare on StayFinder"` to `button: "See hotels"` and save. Wait 10 seconds. In the main tab, click an example. The new card's button says "See hotels".
17. In the same file, under `sites:`, change `enabled: true` to `enabled: false` and save. Wait 70 seconds. In the main tab, open StayBook and click **Search**. If a search is already open, press the mock browser's own reload button instead. No popup appears.
18. Undo your two edits (with git: `git checkout config/offers.yaml`).

**Good to know**

- The server applies a config edit within about 10 seconds. The browser keeps its own list of sites for a minute, so a change to the sites can take about 70 seconds. An invalid edit is logged and the last good rules stay in use.
- A user sees an offer at most 20 times a day (`max_per_user_per_day`). Every new popup counts, even if it isn't opened.
- Reloading the main page creates a new user, so it also resets that limit.

## From offer to recorded booking

```mermaid
sequenceDiagram
    actor User
    participant Browser as Browser (our page)
    participant Server as Our server
    participant DB as Our database
    participant SF as StayFinder

    User->>Browser: Types a sentence, or searches on a listed site
    Browser->>Browser: Site only: check the domain and the must_have details
    Browser->>Server: Message, or matched domain and details
    Server->>Server: Check the current rules
    Server->>DB: Check limits, save the offer as shown
    Server-->>Browser: Offer card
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

A listed site isn't enough: on its home page we don't know yet what the user wants. So an offer appears only after a search. Each time the address changes, these checks run in order, and the first one that fails means no offer. For example, on `https://www.staybook.example/search?city=Rome&from=2027-01-11&to=2027-01-14&guests=2`:

1. **In the browser: is this a listed site?** Only the domain, `www.staybook.example`, is compared with the domains in `config/offers.yaml`. Subdomains count. A site's name elsewhere in the address doesn't, so `news.example/staybook-review` gets no offer.
2. **In the browser: are the `must_have` details there?** The config names the URL parameters each site uses: here `city`, `from`, `to` and `guests`. It also says which details the offer can't do without. For StayFinder that is only the city. The card asks for any others that are missing, empty or repeated.
3. **On our server: do the current rules and limits allow it?** The browser's list can be a minute old, so the server repeats the check against its own rules and drops unusable values, such as a past date. Then it checks the share of users and the daily limit. Only an offer that passes is saved as shown.

If several offers pass the first two checks, the browser asks for them one at a time, highest `priority` first, until it gets one.

**When it asks again.** Only when the offer, the site or one of the named details changes, such as another city or added dates. Sorting the results or opening page 2 keeps the current popup, or the current "no offer", and doesn't use up the daily limit. Reloading, or leaving the search and coming back, asks again.

**Privacy.** Our server never receives the user's browsing history. If a check in the browser fails, the server isn't told about the visit. Otherwise it gets the user ID, the listed domain and the trip details, but never the full address.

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
| A site's offer appears only after a search, once the address has the `must_have` details | On a home page we don't know what the user wants, and an offer would be noise | The domain alone, which is how it worked first. Requiring every detail, which loses users who search without dates |
| A new site offer only when the search changes | Every offer shown counts towards the daily limit | Asking on every address change |
| Chat matches listed sentences | Stands in for an AI's structured answer, which the brief doesn't require | Reading cities and dates from any text |
| Missing details are asked for in the card | StayFinder needs all of them, and guesses are often wrong | Default values, or no offer |
| React with Mantine for the pages | The open site, popup, collapsible chat and conversation are state that several parts share | Plain TypeScript, where we started: the mock browser outgrew it |
| SQLite, and both servers in one container | One command and nothing else to set up | PostgreSQL and separate services: closer to production, but more to run |

A new partner needs config, one module, a line in `partners/registry.py`, and its own settings such as a secret.

All decisions and their costs are in [design-decisions.md](docs/design-decisions.md).

## How we made sure it works

- **Backend and frontend tests** cover the rules and the failure cases: every kind of notification, two identical notifications at the same moment, limits under simultaneous requests, broken config files, and dates around New Year and leap days.
- **A test of the running container** books from the chat and from both websites, using the real `config/offers.yaml`, and follows each booking to its click and offer. It also checks a re-send, a conflict, a wrong signature, config edits without a restart, that data survives a restart, and that an invalid offers file stops the app with a clear message. It also checks that a site's home page gets no offer, and that a search with only a city does. It calls the servers over HTTP and doesn't run the page's own code.
- **CI** runs all of this, plus lint and type checks, on every pull request.
- **The walkthrough above** was followed in the Chromium browser built into the Claude desktop app, against the running container. Some steps on the admin page were clicked by a temporary script, which isn't part of the project.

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

- Each site's addresses stay stable and hold at least the `must_have` details as URL parameters, like `?city=Rome`. If a listed site puts the city in the path, like `/rome/2027-01-11`, no offer appears.
- Each site sells one kind of product. If several offers fit the same search, priority decides, not the product.
