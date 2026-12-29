# Task board

Only the coordinator edits this file. Statuses: `todo`, `planning`, `building`, `in review` (coordinator), `ready to merge` (David), `done`, `blocked`.

| Task | Depends on | Status | PR |
| --- | --- | --- | --- |
| T01 Project skeleton | none | done | [1](https://github.com/DayVid307/stayfinder-integration/pull/1) |
| T09 Architecture diagram | T01 | done | [2](https://github.com/DayVid307/stayfinder-integration/pull/2) |
| T02 Offer rules and chat/site API | T01 | done | [5](https://github.com/DayVid307/stayfinder-integration/pull/5) |
| T03 Clicks and booking notifications | T01 | done | [3](https://github.com/DayVid307/stayfinder-integration/pull/3) |
| T04 Fake StayFinder | T01 | done | [4](https://github.com/DayVid307/stayfinder-integration/pull/4) |
| T05 Chat panel and offer card | T02, T03 | done | [6](https://github.com/DayVid307/stayfinder-integration/pull/6) |
| T06 Vendor pages and on-site offer | T05 | done | [9](https://github.com/DayVid307/stayfinder-integration/pull/9) |
| T07 Admin page | T03, T04 | done | [7](https://github.com/DayVid307/stayfinder-integration/pull/7) |
| T10 Sites open inside the mock browser | T06 | done | [10](https://github.com/DayVid307/stayfinder-integration/pull/10) |
| T11 Group frontend files by feature | T10 | done | [11](https://github.com/DayVid307/stayfinder-integration/pull/11) |
| T12 React mock browser | T11 | done | [12](https://github.com/DayVid307/stayfinder-integration/pull/12) |
| T13 React admin page | T12 | done | [13](https://github.com/DayVid307/stayfinder-integration/pull/13) |
| T08 End-to-end check and README | all, including T09 to T13 | done | [14](https://github.com/DayVid307/stayfinder-integration/pull/14) |
| T14 Site offers only after a search | T08 | done | [15](https://github.com/DayVid307/stayfinder-integration/pull/15) |
| T15 Site offers on a timer | T14 | done | [16](https://github.com/DayVid307/stayfinder-integration/pull/16) |
| T16 Site offers stay on their site | T15 | ready to merge | [17](https://github.com/DayVid307/stayfinder-integration/pull/17) |

T02, T03 and T04 can run at the same time. So can T05 and T07.

Every task includes tests for what it adds. "Done when" lists what the reviewer checks beyond that.

## T01 Project skeleton

Both servers start from one command with a health check, settings, the database schema, the frontend build, Docker and CI. Also the shared types that later tasks need: offer config models, and the partner interface.

Done when:
- `docker compose up` from a clean clone serves placeholder pages on 3000 and 4000
- the database survives a restart, and `config/offers.yaml` can be edited without a rebuild
- each server can call the other over HTTP without blocking
- CI runs lint, type checks, tests and a Docker build on every PR

## T02 Offer rules and chat/site API

Config loading and refresh, sentence matching, weekend dates, limits, and the four offer routes. Stores `offers_shown`.

Done when:
- "hotel in Rome next weekend for 2" returns a complete card, and "hotel in Rome" returns one with missing details
- disabling a surface, changing limits and breaking the file behave as documented, without a restart
- limits hold under simultaneous requests
- an offer naming an unknown partner, or whose details don't match what the partner needs, is rejected as an invalid file

## T03 Clicks and booking notifications

The StayFinder partner module, `/go`, and the notification route. Tests insert their own `offers_shown` rows, so this doesn't wait for T02.

Done when:
- every row of the notification table in `architecture.md` has a test, including two simultaneous identical notifications
- the signature test includes `412.50` and values that need URL encoding
- a city such as "São Paulo" reaches the partner link correctly encoded

## T04 Fake StayFinder

The search, booking and confirmation pages, the notification sender, and the control API.

Done when:
- booking sends a correctly signed notification to the configured URL
- re-send and custom values work, including a deliberately wrong signature
- our backend being unreachable doesn't break the booking page

## T05 Chat panel and offer card

The chat page at about 380px, clickable suggestions, new IDs on each load, and an offer card reused by T06.

Done when:
- both example sentences work through to StayFinder in a new tab
- an unlisted sentence gets a sensible reply and no offer
- user text is never inserted as HTML

## T06 Vendor pages and on-site offer

Two sample vendor pages, StayBook and Agodo, and the script that matches addresses in the browser.

Done when:
- StayBook and Agodo show a prefilled offer
- a site that isn't listed gets no offer and makes no offer request, shown by tests and by removing a vendor from the config
- nothing is left of TripNest, the third sample that was dropped
- the full address is never sent to the backend
- sample links always use future dates

## T07 Admin page

Performance, clicks, bookings and their links, sent notifications with re-send buttons, and the custom form.

Done when:
- a booking can be followed to its click and the offer shown
- repeats, conflicts and unlinked bookings are visible
- the page still shows our data when the fake can't be reached

## T09 Architecture diagram

One complete diagram of the components and how they talk to each other, drawn in Mermaid so GitHub displays it and it can be edited as text. It lives in the README, and `docs/architecture-diagram.md` explains how to read it. The sequence diagram stays in T08.

It is drawn now from the design and the T01 code, showing the finished system. T08 checks it again once everything is built.

Done when:
- it shows the browser pages, both servers and their ports, the modules inside our backend, both databases, `config/offers.yaml` and the environment settings
- every arrow says what is sent and in which direction, and the browser's calls are distinct from server-to-server calls
- the boundary between our product and StayFinder is clear, and test-only parts are marked
- it matches `architecture.md` and the merged code, and says which parts aren't built yet
- it is readable on GitHub in light and dark mode

## T10 Sites open inside the mock browser

The sample sites open in the left area of the chat page instead of a new tab, so the assistant stays beside them as it would in the real product. Asked for by David after T06.

Done when:
- opening a site keeps the conversation and the user ID
- the site's own offer still appears and leads to a linked booking
- StayFinder and the admin page still open in a new tab

## T11 Group frontend files by feature

Move `frontend/src` into `chat/`, `sites/`, `admin/` and `shared/`. No change in behavior.

**Done when:** all checks pass, the built JavaScript matches the previous build, and `chat`, `sites` and `admin` import only from `shared`.

## T12 React mock browser

Rebuild the main page in React with Mantine, and make it look and behave like a real browser. Asked for by David after T11. The admin page keeps its current code until T13.

Done when:
- the left side looks like a browser window: a tab with the open site's name, back, forward and reload buttons, and the site's pretend address in a realistic address bar. Buttons that are shown work, or are visibly disabled
- the sample sites open inside that window, and the new tab page links to them
- the assistant can be collapsed and expanded. The conversation, a half-typed message and the user ID survive both that and opening sites
- on a matching site, a small popup appears. Clicking it opens the offer card, and the card can be closed. Booking from it is linked under "Websites"
- a chat offer still shows its card directly, and the brief's sentence still leads to a linked booking
- everything works with the keyboard and is labelled for screen readers, and the layout works at 1280 and 420 pixels wide
- the old vendor pages, their route, their CSS and any other unused code are gone
- the tests cover the same behavior as before, plus the popup and the collapsing

## T13 React admin page

Rebuild the admin page with the same theme and the same features.

Done when:
- everything the page does today still works: data, refreshing when the tab is shown again, re-send, copy to form, custom notifications, and separate errors for our data and StayFinder's
- the tests cover the same behavior as before
- no plain TypeScript page code or unused CSS is left

## T08 End-to-end check and README

An automated test of the full flow in the running container, and the README the brief asks for.

Done when:
- the walkthrough was followed from a clean clone and matches what appears
- an invalid offers file at startup stops the app with one clear message, not a long traceback
- every README item in `brief.md` is covered
- the walkthrough says how long config edits take to show (about 10 seconds, and up to about 70 for the browser's site list), and that each site visit showing a popup counts towards the daily limit
- the end-to-end test covers a vendor site using the real `config/offers.yaml`
- the architecture diagram matches the finished code, with its "not built yet" note removed

## T14 Site offers only after a search

Today a listed domain is enough to show an offer, so it would appear even on a site's home page. After this task, an offer appears only once the address shows what the user is looking for. Decided by David after T08.

**The check, on every address change:**
1. In the browser, keep the offers that list this domain.
2. In the browser, keep those whose `must_have` details are all in the address, each with a value. For StayFinder that is the city. Dates and adults are used if present, and the card asks for the rest.
3. Ask the backend for the remaining offers, highest priority first. It checks the current rules again, including `must_have`, then the share of users and the daily limit.

**Config:** a new line in `offers.yaml`, `show_on.sites.must_have: [dest]`. It is separate from a detail's `required: true`, which means "needed before the click".

**When to ask again:** only when the site or one of the details named in the config changes. Sorting or opening page 2 keeps the current popup. A "no offer" answer is remembered in the same way. Reloading counts as a new visit.

**Demo:** StayBook and Agodo open on a home page with a clean address. Their search form changes the address, and its dates are optional.

**Not included:** telling apart different products on one site. If several offers fit, priority decides. The README states this as an assumption.

Done when:
- a home page shows no popup and makes no offer request
- a search with only a city shows a popup, and its card asks for the dates
- adding dates or changing the city brings a new offer, and the limits are checked again
- a change to any other URL parameter keeps the popup and makes no offer request, shown by tests
- going back to the home page removes the popup, and going forward to the search asks again
- the backend refuses a request without the `must_have` details, and records nothing as shown
- an offers file is rejected if `must_have` names an unknown detail, or one that a listed site doesn't map to a URL parameter
- the end-to-end test covers a search with only a city, and still books from both sites
- the README matches the new behavior: the walkthrough, "How a site is matched", the sequence diagram, the decisions table and the assumptions. The changed walkthrough steps were followed in a browser

## T15 Site offers on a timer

A site offer stops belonging to the page the user is on. A search starts a timer, details are gathered until it ends, and one offer then appears wherever the user is. Decided by David after T14. The full rules are in `architecture.md`, "The site offer timer".

**Config:** each vendor gets `gather_info_seconds`, 15 in the shipped file.

**Stays from T14:** `must_have` and its backend check, the home pages, the search form and the address history. Most of `use-site-offer.ts` is replaced.

Done when:
- a home page starts no timer. A search with a city starts one, and the backend isn't asked until it ends
- the popup appears when the timer ends, also on the new tab page and on other sites
- Rome on StayBook, then Paris with dates on Agodo within the time, gives one offer for Paris with those dates, credited to StayBook
- a later search without dates keeps the earlier dates
- no second timer starts while one is running, while the backend is answering, or while a site offer is visible
- the popup can be dismissed with the keyboard and the mouse. Closing the card only shrinks it back to the popup
- after a dismissal, a refusal or a failed request, the same site starts nothing, and a search on a different listed site starts a new timer
- reloading the real page clears everything. The mock browser's reload button doesn't
- an offers file with a missing `gather_info_seconds`, or one that isn't a whole number from 1 to 3600, is rejected
- the tests use a fake clock, so they don't wait
- chat offers behave as before
- the README matches: the walkthrough with its waiting time, "How a site is matched", the sequence diagram, the decisions table, the daily limit note and the assumptions. The changed walkthrough steps were followed in a browser

## T16 Site offers stay on their site

A site offer now belongs to one visit to one listed site, like an ad on that site. It replaces T15's offer that followed the user across the browser. Decided by David after T15. The full rules are in `architecture.md`, from "The site offer belongs to one visit to one listed site".

**Stays from T15:** the timer, `gather_info_seconds`, `must_have`, one request when the timer ends, the popup with its X, and the card's minus.

**Goes away:** adding details from another site, the popup on other pages, and the "last site that gave details" rule.

Done when:
- a search with a city starts the timer, and the popup appears on that site when it ends, also on its home page
- later searches on the same site update the details until the timer ends
- leaving for another site or the new tab page, before or after the timer ends, wipes the timer, the details and the popup at once, even while the site rules are loading
- an answer that arrives after leaving shows nothing, also when the user is already back on the site
- coming back starts from zero, and a new search with a city can bring a new offer
- a dismissed site stays quiet after leaving and coming back, and other listed sites still work
- after a refusal or a failed request, nothing more is asked during that visit
- a visible offer and the values typed in its card survive searches and the mock reload button on the same site
- the backend again keeps only the details the credited site maps
- unused code from T15 is gone, and the result is no longer than before
- the README matches: the walkthrough, "How a site is matched", the sequence diagram, the decisions table and the assumptions. The changed walkthrough steps were followed in a browser
