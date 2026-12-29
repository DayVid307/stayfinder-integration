# Architecture diagram: reading guide

[The diagram is in the README](../README.md#architecture), which has the only copy. This page explains how to read it and lists every request.

## How to read it

- **Thin arrows** are requests from the user's browser. **Thick arrows** are requests from one server to the other. **Dotted arrows** stay inside one side.
- An arrow starts at the part that acts. Arrow 2 is the only reply drawn: it answers the click.
- **1 to 4 follow one booking.** We save the click under a random ID and redirect the browser to StayFinder with that ID, called `subid`. After the booking, StayFinder's server sends the same `subid` to our server, so we can link the booking to the click.
- **Neither side uses the other's database.** They exchange data only over HTTP.
- **Both servers share one process and one container here**, started by `backend/run.py`. A real partner would run its own server elsewhere.
- **Test-only parts** are the whole StayFinder box, `test_tools/` and the notification controls on the admin page. The real StayFinder would replace the fake.
- Folders are inside `backend/app/`. The fake is `backend/fake_stayfinder/`. Settings are read once at startup, and other parts of each server use them too. [Architecture and contracts](architecture.md#settings) lists them all.

## Requests between the parts

| From | To | Request | What is sent |
| --- | --- | --- | --- |
| The browser | Our server | `GET /`, `/admin`, `/assets/...` | Nothing; gets the page, its code and its styles |
| Chat panel | Our server | `GET /api/chat/suggestions` | Nothing; gets example sentences |
| Chat panel | Our server | `POST /api/chat` | User ID, conversation ID and message; gets a reply, with an offer if one matches |
| Browser window | Our server | `GET /api/site-rules` | Nothing; gets the sites where offers appear |
| Browser window | Our server | `POST /api/offers/site` | User ID, conversation ID, offer ID, the domain where the timer started and the collected trip details, never a full address; gets an offer or none |
| Offer card (**1**) | Our server | `GET /go/{shown_id}` | Trip details; gets the redirect (**2**) |
| Browser's new tab (**3**) | StayFinder's server | `GET /search` | `dest`, `checkin`, `checkout`, `adults`, `aff` (our affiliate ID), `subid` |
| Browser's new tab (**3**) | StayFinder's server | `POST /book` | The booking; gets a confirmation |
| StayFinder's server (**4**) | Our server | `GET /partners/stayfinder/notification` | `subid`, `order_id`, `amount`, `currency`, and `sig`, a signature that proves who sent it |
| Admin page | Our server | `GET /api/admin/overview` | Nothing; gets performance, clicks and bookings |
| Admin page, test-only | Our server | `/api/test-tools/notifications` | List, re-send, or send with custom values |
| Our server, test-only | StayFinder's server | `/api/notifications` | The same request, passed on |
