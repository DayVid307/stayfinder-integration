import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Card } from "../shared/api";
import { SITE_RULES_MAX_AGE_MS } from "./site-rules";
import { useSiteOffer } from "./use-site-offer";

// The network and the clock are the only things replaced. Each request waits until the test
// answers it.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

const STAYBOOK_SECONDS = 15;
const AGODO_SECONDS = 60;
const RULES = {
  offers: [
    {
      offer_id: "hotels",
      priority: 1,
      must_have: ["dest"],
      vendors: [
        {
          domain: "staybook.example",
          gather_info_seconds: STAYBOOK_SECONDS,
          fields: { dest: "city", checkin: "from" },
        },
        {
          domain: "agodo.example",
          gather_info_seconds: AGODO_SECONDS,
          fields: { dest: "place", checkin: "arrive" },
        },
      ],
    },
  ],
};
const NEW_TAB = "";
const HOME = "https://www.staybook.example/";
const ROME = `${HOME}search?city=Rome`;
const OSLO = `${HOME}search?city=Oslo`;
const AGODO_HOME = "https://www.agodo.example/";
const PARIS = `${AGODO_HOME}search?place=Paris`;

type Answer = (body: object | Error) => Promise<void>;
let rulesRequests: Answer[];
let offerRequests: { body: any; answer: Answer }[];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  warn.mockClear();
  rulesRequests = [];
  offerRequests = [];
  fetchMock.mockReset().mockImplementation(
    (path, options) =>
      new Promise((resolve, reject) => {
        const answer: Answer = async (body) => {
          if (body instanceof Error) reject(body);
          else resolve(Response.json(body));
          await wait(0);
        };
        if (path === "/api/site-rules") rulesRequests.push(answer);
        else offerRequests.push({ body: JSON.parse(String(options?.body)), answer });
      }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const wait = (milliseconds: number) => act(() => vi.advanceTimersByTimeAsync(milliseconds));
const waitSeconds = (seconds: number) => wait(seconds * 1000);
const card = (title: string): { offer: Card } => ({
  offer: { shown_id: title, offer_id: "hotels", title, button: "See", details: [] },
});

function start() {
  const { result, unmount } = renderHook(() => useSiteOffer("user-1"), { wrapper: StrictMode });
  return {
    unmount,
    title: () => result.current.card?.title ?? null,
    dismiss: () => act(() => result.current.dismiss()),
    goTo: async (address: string) => {
      result.current.checkAddress(address);
      await wait(0);
    },
  };
}

/** A user who searched for Rome on StayBook. The timer has just started. */
async function startInRome() {
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!(RULES);
  return user;
}

/** The same user after the timer, with the request sent but not answered. */
async function startAsking() {
  const user = await startInRome();
  await waitSeconds(STAYBOOK_SECONDS);
  return user;
}

const expectNoTimer = async (requestsSoFar: number) => {
  await waitSeconds(AGODO_SECONDS * 2);
  expect(offerRequests).toHaveLength(requestsSoFar);
};

test("a home page starts no timer", async () => {
  const user = start();
  await user.goTo(HOME);
  await rulesRequests[0]!(RULES);
  await expectNoTimer(0);
});

test("a search asks once, exactly when the timer ends, and sends only what is needed", async () => {
  const user = start();
  await user.goTo(`${ROME}&from=2027-01-08&session=secret`);
  await rulesRequests[0]!(RULES);
  await wait(STAYBOOK_SECONDS * 1000 - 1);
  expect(offerRequests).toEqual([]);
  await wait(1);
  expect(offerRequests.map(({ body }) => body)).toEqual([
    {
      user_id: "user-1",
      conversation_id: expect.stringMatching(/^[0-9a-f]{32}$/),
      offer_id: "hotels",
      domain: "staybook.example",
      details: { dest: "Rome", checkin: "2027-01-08" },
    },
  ]);
  expect(user.title()).toBeNull();
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBe("Rome");
  await expectNoTimer(1);
});

test("searches on both sites give one offer, on the first timer and credited to its site", async () => {
  const user = await startInRome();
  await waitSeconds(10);
  await user.goTo(AGODO_HOME);
  await user.goTo(`${PARIS}&arrive=2027-02-01`);
  await user.goTo(PARIS); // without the date, which is kept
  await user.goTo(NEW_TAB);
  await waitSeconds(STAYBOOK_SECONDS - 10);
  expect(offerRequests).toHaveLength(1);
  expect(offerRequests[0]!.body).toMatchObject({
    domain: "staybook.example",
    details: { dest: "Paris", checkin: "2027-02-01" },
  });
  await offerRequests[0]!.answer(card("Paris"));
  expect(user.title()).toBe("Paris");
  await expectNoTimer(1);
});

test("searches while the server is answering start nothing and don't change the answer", async () => {
  const user = await startAsking();
  await user.goTo(PARIS);
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBe("Rome");
  await expectNoTimer(1);
});

test("searches while an offer is visible keep it and start nothing", async () => {
  const user = await startAsking();
  await offerRequests[0]!.answer(card("Rome"));
  for (const address of [PARIS, HOME, NEW_TAB, OSLO]) await user.goTo(address);
  expect(user.title()).toBe("Rome");
  await expectNoTimer(1);
});

type User = Awaited<ReturnType<typeof startAsking>>;
const ENDINGS: [string, (user: User) => Promise<void>][] = [
  [
    "a dismissal",
    async (user) => {
      await offerRequests[0]!.answer(card("Rome"));
      user.dismiss();
    },
  ],
  ["a refusal", () => offerRequests[0]!.answer({ offer: null })],
  ["a failed request", () => offerRequests[0]!.answer(new TypeError("Failed to fetch"))],
];

test.each(ENDINGS)("after %s, the same site starts nothing, even after other pages", async (_case, end) => {
  const user = await startAsking();
  await end(user);
  expect(user.title()).toBeNull();
  for (const address of [ROME, NEW_TAB, OSLO, AGODO_HOME, ROME]) await user.goTo(address);
  await expectNoTimer(1);
});

test.each(ENDINGS)("after %s, a search on another listed site starts its own timer", async (_case, end) => {
  const user = await startAsking();
  await end(user);
  await user.goTo(PARIS);
  await waitSeconds(AGODO_SECONDS);
  expect(offerRequests).toHaveLength(2);
  const [first, second] = offerRequests.map(({ body }) => body);
  expect(second).toMatchObject({ domain: "agodo.example", details: { dest: "Paris" } });
  expect(second.conversation_id).not.toBe(first.conversation_id);
  await offerRequests[1]!.answer(card("Paris"));
  expect(user.title()).toBe("Paris");
});

test("the blocked site is the last one that gave details, not the one that started", async () => {
  const user = await startInRome();
  await user.goTo(PARIS);
  await waitSeconds(STAYBOOK_SECONDS);
  await offerRequests[0]!.answer({ offer: null });
  await user.goTo(PARIS);
  await expectNoTimer(1);
  await user.goTo(ROME);
  await rulesRequests[1]!(RULES); // the saved list has expired by now
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests).toHaveLength(2);
});

test("dismissing on another site's results starts nothing until the address changes", async () => {
  const user = await startAsking();
  await offerRequests[0]!.answer(card("Rome"));
  await user.goTo(PARIS);
  user.dismiss();
  await waitSeconds(30);
  expect(offerRequests).toHaveLength(1);
  await user.goTo(PARIS); // the mock browser's reload
  await waitSeconds(AGODO_SECONDS);
  expect(offerRequests).toHaveLength(2);
});

test("searches made while the rules are loading are kept, in order", async () => {
  const user = start();
  await user.goTo(ROME);
  await user.goTo(`${PARIS}&arrive=2027-02-01`);
  await user.goTo(NEW_TAB);
  await rulesRequests[0]!(RULES);
  expect(rulesRequests).toHaveLength(1);
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests[0]!.body).toMatchObject({
    domain: "staybook.example",
    details: { dest: "Paris", checkin: "2027-02-01" },
  });
});

test("if the rules can't be fetched, only that address is ignored", async () => {
  const user = start();
  await user.goTo(ROME);
  await user.goTo(PARIS);
  await rulesRequests[0]!(new DOMException("No answer in 10 seconds", "TimeoutError"));
  expect(warn).toHaveBeenCalledTimes(1);
  await rulesRequests[1]!(RULES);
  await waitSeconds(AGODO_SECONDS);
  expect(offerRequests.map(({ body }) => body.details)).toEqual([{ dest: "Paris" }]);
});

test("a running timer needs no new rules, even after the saved ones expire", async () => {
  const user = start();
  await user.goTo(PARIS);
  await rulesRequests[0]!(RULES);
  vi.setSystemTime(Date.now() + SITE_RULES_MAX_AGE_MS);
  await user.goTo(OSLO);
  expect(rulesRequests).toHaveLength(1);
  await waitSeconds(AGODO_SECONDS);
  expect(offerRequests[0]!.body).toMatchObject({ domain: "agodo.example", details: { dest: "Oslo" } });
});

test("closing the page stops the timer", async () => {
  const user = await startInRome();
  user.unmount();
  await expectNoTimer(0);
});

test("rules that arrive after closing the page start no timer", async () => {
  const user = start();
  await user.goTo(ROME);
  user.unmount();
  await rulesRequests[0]!(RULES);
  await expectNoTimer(0);
});

test("an answer that arrives after closing the page is ignored, and a new page starts empty", async () => {
  const before = await startAsking();
  before.unmount();
  await offerRequests[0]!.answer(card("Rome"));
  const after = start();
  expect(after.title()).toBeNull();
  await after.goTo(ROME); // not blocked
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests).toHaveLength(2);
  expect(warn).not.toHaveBeenCalled();
});
