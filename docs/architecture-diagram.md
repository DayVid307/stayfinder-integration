# Architecture diagram

How the parts of the finished system talk to each other, from showing a hotel offer to recording the booking.

<!-- NOT BUILT YET: delete this note when everything is built, with the three marked lines at the end of the diagram. -->
> **Not built yet:** boxes with a dashed border are only placeholders or partly written. StayFinder's database exists but has no tables yet.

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
    subgraph browser["USER'S BROWSER: our pages, loaded from port 3000 (pages.py)"]
        vendor["<b>Vendor pages</b><br/>match the address here,<br/>show the offer card"]
        chat["<b>Chat panel</b><br/>shows the offer card"]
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
    vendor -->|"asks for rules;<br/>sends a match"| offers
    chat -->|"1. offer click"| partners
    vendor -->|"1. offer click"| partners
    chat -->|"message"| offers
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

    %% NOT BUILT YET: delete these three lines when everything is built
    classDef notBuilt stroke-dasharray:6 4
    class chat,vendor,adminPage,offers,partners,adminApi,testTools,sfPage,sfServer notBuilt
```

## How to read it

- **Thin arrows** are requests from the user's browser. **Thick arrows** are requests from one server to the other. **Dotted arrows** stay inside one side.
- An arrow starts at the part that acts. Arrow 2 is the only reply drawn: it answers the click.
- **1 to 4 follow one booking.** We save the click under a random ID and redirect the browser to StayFinder with that ID, called `subid`. After the booking, StayFinder's server sends the same `subid` to our server, so we can link the booking to the click.
- **Neither side can touch the other's database.** They exchange data only over HTTP.
- **Both servers share one process and one container here**, started by `backend/run.py`. A real partner would run its own server elsewhere.
- **Test-only parts** are the whole StayFinder box, `test_tools/` and the notification controls on the admin page. The real StayFinder would replace the fake.
- Folders are inside `backend/app/`. The fake is `backend/fake_stayfinder/`. Settings are read once at startup, and other parts of each server use them too. [Architecture and contracts](architecture.md#settings) lists them all.

## Requests between the parts

| From | To | Request | What is sent |
| --- | --- | --- | --- |
| Any of our pages | Our server | `GET /`, `/vendors/{vendor}`, `/admin` | Nothing; gets the page |
| Chat panel | Our server | `GET /api/chat/suggestions` | Nothing; gets example sentences |
| Chat panel | Our server | `POST /api/chat` | User ID, conversation ID and message; gets a reply, with an offer if one matches |
| Vendor page | Our server | `GET /api/site-rules` | Nothing; gets the sites where offers appear |
| Vendor page | Our server | `POST /api/offers/site` | User ID, conversation ID, offer ID, matched domain and trip details, never the full address; gets an offer or none |
| Offer card (**1**) | Our server | `GET /go/{shown_id}` | Trip details; gets the redirect (**2**) |
| Browser's new tab (**3**) | StayFinder's server | `GET /search` | `dest`, `checkin`, `checkout`, `adults`, `aff` (our affiliate ID), `subid` |
| Browser's new tab (**3**) | StayFinder's server | `POST /book` | The booking; gets a confirmation |
| StayFinder's server (**4**) | Our server | `GET /partners/stayfinder/notification` | `subid`, `order_id`, `amount`, `currency`, and `sig`, a signature that proves who sent it |
| Admin page | Our server | `GET /api/admin/overview` | Nothing; gets performance, clicks and bookings |
| Admin page, test-only | Our server | `/api/test-tools/notifications` | List, re-send, or send with custom values |
| Our server, test-only | StayFinder's server | `/api/notifications` | The same request, passed on |
