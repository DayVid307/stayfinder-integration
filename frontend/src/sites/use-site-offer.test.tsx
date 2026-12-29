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

test("later searches on the site update the details, and a missing one keeps its earlier value", async () => {
  const user = await startInRome();
  await waitSeconds(10);
  await user.goTo(`${OSLO}&from=2027-02-01`);
  await user.goTo("https://m.staybook.example/search?city=Bergen"); // a subdomain, without the date
  await user.goTo(HOME);
  await waitSeconds(STAYBOOK_SECONDS - 10);
  expect(offerRequests).toHaveLength(1);
  expect(offerRequests[0]!.body).toMatchObject({
    domain: "staybook.example",
    details: { dest: "Bergen", checkin: "2027-02-01" },
  });
  await offerRequests[0]!.answer(card("Bergen"));
  expect(user.title()).toBe("Bergen"); // on the home page
});

test("searches on the site while the server answers, or while the offer is visible, change nothing", async () => {
  const user = await startAsking();
  await user.goTo(OSLO);
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBe("Rome");
  for (const address of [HOME, OSLO, OSLO]) await user.goTo(address);
  expect(user.title()).toBe("Rome");
  await expectNoTimer(1);
});

const OUTSIDE = [NEW_TAB, AGODO_HOME, "https://other.example/?city=Rome"];

test.each(OUTSIDE)("leaving for %j stops the timer, and coming back starts nothing by itself", async (outside) => {
  const user = await startInRome();
  await waitSeconds(STAYBOOK_SECONDS - 1);
  await user.goTo(outside);
  await user.goTo(HOME);
  await expectNoTimer(0);
});

test.each(OUTSIDE)("leaving for %j removes the offer at once, even if the rules never load", async (outside) => {
  const user = await startAsking();
  await offerRequests[0]!.answer(card("Rome"));
  vi.setSystemTime(Date.now() + SITE_RULES_MAX_AGE_MS);
  await user.goTo(outside);
  expect(rulesRequests).toHaveLength(2); // the second one has no answer
  expect(user.title()).toBeNull();
});

test("leaving stops the timer at once, even if the rules never load", async () => {
  const user = await startInRome();
  vi.setSystemTime(Date.now() + SITE_RULES_MAX_AGE_MS);
  await user.goTo(NEW_TAB);
  expect(rulesRequests).toHaveLength(2);
  await expectNoTimer(0);
});

test("a new visit starts from zero and gets its own offer", async () => {
  const user = start();
  await user.goTo(`${ROME}&from=2027-01-08`);
  await rulesRequests[0]!(RULES);
  await waitSeconds(10);
  await user.goTo(NEW_TAB);
  await user.goTo(OSLO);
  await wait(STAYBOOK_SECONDS * 1000 - 1);
  expect(offerRequests).toEqual([]);
  await wait(1);
  expect(offerRequests.map(({ body }) => body.details)).toEqual([{ dest: "Oslo" }]); // no date
  await offerRequests[0]!.answer(card("Oslo"));
  expect(user.title()).toBe("Oslo");
});

test("another listed site has its own timer and gets its own credit", async () => {
  const user = await startAsking();
  await offerRequests[0]!.answer(card("Rome"));
  await user.goTo(PARIS);
  expect(user.title()).toBeNull();
  await waitSeconds(AGODO_SECONDS);
  const [first, second] = offerRequests.map(({ body }) => body);
  expect(second).toMatchObject({ domain: "agodo.example", details: { dest: "Paris" } });
  expect(second.conversation_id).not.toBe(first.conversation_id);
});

test("a subdomain that is also listed is still part of the parent's visit", async () => {
  const hotels = RULES.offers[0]!;
  const uk = { domain: "uk.staybook.example", gather_info_seconds: 60, fields: { dest: "town" } };
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!({ offers: [{ ...hotels, vendors: [uk, ...hotels.vendors] }] });
  await user.goTo("https://uk.staybook.example/search?city=Leeds&town=York");
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests[0]!.body).toMatchObject({ domain: "staybook.example", details: { dest: "Leeds" } });
});

test("an answer that arrives after leaving shows nothing, also in a new visit to the same site", async () => {
  const user = await startAsking();
  await user.goTo(NEW_TAB);
  await user.goTo(OSLO);
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBeNull();
  await waitSeconds(STAYBOOK_SECONDS);
  await offerRequests[1]!.answer(card("Oslo"));
  expect(user.title()).toBe("Oslo");
});

test("a dismissed site stays quiet for every offer, and another listed site still works", async () => {
  const other = { ...RULES.offers[0]!, offer_id: "other", priority: 0 };
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!({ offers: [...RULES.offers, other] });
  await waitSeconds(STAYBOOK_SECONDS);
  await offerRequests[0]!.answer(card("Rome"));
  user.dismiss();
  expect(user.title()).toBeNull();
  const again = "https://m.staybook.example/search?city=Oslo";
  for (const address of [OSLO, NEW_TAB, ROME, AGODO_HOME, again]) await user.goTo(address);
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests).toHaveLength(1);
  await user.goTo(PARIS);
  await waitSeconds(AGODO_SECONDS);
  expect(offerRequests.map(({ body }) => body.domain)).toEqual(["staybook.example", "agodo.example"]);
});

test.each([
  ["a refusal", { offer: null }],
  ["a failed request", new TypeError("Failed to fetch")],
])("after %s, the visit stays quiet, and a new visit can ask again", async (_case, answer) => {
  const user = await startAsking();
  await offerRequests[0]!.answer(answer);
  for (const address of [OSLO, HOME, ROME]) await user.goTo(address);
  await expectNoTimer(1);
  await user.goTo(NEW_TAB);
  await rulesRequests[1]!(RULES); // the saved list has expired by now
  await user.goTo(ROME);
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests).toHaveLength(2);
});

test("searches made while the rules are loading are kept, in order", async () => {
  const user = start();
  await user.goTo(`${ROME}&from=2027-02-01`);
  await user.goTo(OSLO);
  await user.goTo(HOME);
  await rulesRequests[0]!(RULES);
  expect(rulesRequests).toHaveLength(1);
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests[0]!.body.details).toEqual({ dest: "Oslo", checkin: "2027-02-01" });
});

test("a search before leaving starts nothing when the rules arrive later", async () => {
  const user = start();
  for (const address of [ROME, NEW_TAB, HOME]) await user.goTo(address);
  await rulesRequests[0]!(RULES);
  await expectNoTimer(0);
});

test("the same without storage, where every address outside a visit fetches the rules", async () => {
  const storage = localStorage;
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  const user = start();
  for (const address of [ROME, NEW_TAB, HOME]) await user.goTo(address);
  for (const request of [0, 1, 2]) await rulesRequests[request]!(RULES);
  await expectNoTimer(0);
  vi.stubGlobal("localStorage", storage);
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
  await user.goTo(`${AGODO_HOME}search?place=Lyon`);
  expect(rulesRequests).toHaveLength(1);
  await waitSeconds(AGODO_SECONDS);
  expect(offerRequests[0]!.body.details).toEqual({ dest: "Lyon" });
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
  await after.goTo(ROME);
  await waitSeconds(STAYBOOK_SECONDS);
  expect(offerRequests).toHaveLength(2);
  expect(warn).not.toHaveBeenCalled();
});
