import { act, cleanup, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Card } from "../shared/api";
import { SITE_RULES_MAX_AGE_MS } from "./site-rules";
import { useSiteOffer } from "./use-site-offer";

// The network is the only thing replaced. Each request waits until the test answers it.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

const RULES = {
  offers: [
    {
      offer_id: "hotels",
      priority: 1,
      must_have: ["dest"],
      vendors: [{ domain: "staybook.example", fields: { dest: "city", checkin: "from" } }],
    },
  ],
};
const HOME = "https://www.staybook.example/";
const ROME = `${HOME}search?city=Rome`;
const ROME_SORTED = `${ROME}&sort=price&page=2`;
const PARIS = `${HOME}search?city=Paris`;

type Answer = (body: object | Error) => Promise<void>;
let rulesRequests: Answer[];
let offerRequests: { body: any; answer: Answer }[];

beforeEach(() => {
  localStorage.clear();
  warn.mockClear();
  rulesRequests = [];
  offerRequests = [];
  fetchMock.mockReset().mockImplementation(
    (path, options) =>
      new Promise((resolve, reject) => {
        const answer: Answer = (body) =>
          act(async () => {
            if (body instanceof Error) reject(body);
            else resolve(Response.json(body));
            await settle();
          });
        if (path === "/api/site-rules") rulesRequests.push(answer);
        else offerRequests.push({ body: JSON.parse(String(options?.body)), answer });
      }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const settle = () => new Promise((resolve) => setImmediate(resolve));
const card = (title: string): { offer: Card } => ({
  offer: { shown_id: title, offer_id: "hotels", title, button: "See", details: [] },
});

function start() {
  const { result } = renderHook(() => useSiteOffer("user-1"), { wrapper: StrictMode });
  return {
    title: () => result.current.card?.title ?? null,
    card: () => result.current.card,
    goTo: (address: string, reloading = false) =>
      act(async () => {
        void result.current.checkAddress(address, reloading);
        await settle();
      }),
  };
}

/** A user who searched for Rome and sees the answer. */
async function startInRome(answer: object | Error = card("Rome")) {
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!(RULES);
  await offerRequests[0]!.answer(answer);
  return user;
}

const expireRules = () => vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + SITE_RULES_MAX_AGE_MS });

test("a home page makes no offer request, and a search sends only what is needed", async () => {
  const user = start();
  await user.goTo(HOME);
  await rulesRequests[0]!(RULES);
  expect(offerRequests).toEqual([]);

  await user.goTo(`${ROME}&from=2027-01-08&session=secret`);
  expect(offerRequests.map(({ body }) => body)).toEqual([
    {
      user_id: "user-1",
      conversation_id: expect.stringMatching(/^[0-9a-f]{32}$/),
      offer_id: "hotels",
      domain: "staybook.example",
      details: { dest: "Rome", checkin: "2027-01-08" },
    },
  ]);
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBe("Rome");
});

test("another parameter keeps the same card and asks for nothing", async () => {
  const user = await startInRome();
  const before = user.card();
  await user.goTo(ROME_SORTED);
  await user.goTo(ROME);
  expect(user.card()).toBe(before);
  expect(offerRequests).toHaveLength(1);
});

test("another parameter keeps the card while expired rules are fetched again", async () => {
  const user = await startInRome();
  const before = user.card();
  expireRules();
  await user.goTo(ROME_SORTED);
  expect(rulesRequests).toHaveLength(2);
  expect(user.card()).toBe(before);
  await rulesRequests[1]!(RULES);
  expect(user.card()).toBe(before);
  expect(offerRequests).toHaveLength(1);
});

test("an answer is still used if only another parameter changed meanwhile", async () => {
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!(RULES);
  await user.goTo(ROME_SORTED);
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBe("Rome");
  expect(offerRequests).toHaveLength(1);
});

test.each([
  ["no offer", { offer: null }],
  ["a failed request", new TypeError("Failed to fetch")],
])("%s is remembered until the search changes or the page is reloaded", async (_case, answer) => {
  const user = await startInRome(answer);
  await user.goTo(ROME_SORTED);
  expect(offerRequests).toHaveLength(1);
  await user.goTo(ROME_SORTED, true);
  expect(offerRequests).toHaveLength(2);
  await user.goTo(PARIS);
  expect(offerRequests).toHaveLength(3);
});

test.each([
  ["another city", PARIS],
  ["an added date", `${ROME}&from=2027-01-08`],
])("%s removes the card at once and asks again", async (_case, address) => {
  const user = await startInRome();
  await user.goTo(address);
  expect(user.title()).toBeNull();
  expect(offerRequests).toHaveLength(2);
  await offerRequests[1]!.answer(card("New"));
  expect(user.title()).toBe("New");
});

test("a late answer to an earlier search is ignored", async () => {
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!(RULES);
  await user.goTo(PARIS);
  await offerRequests[1]!.answer(card("Paris"));
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBe("Paris");
});

test("a late answer is ignored on the home page, even while the rules are being fetched", async () => {
  const user = start();
  await user.goTo(ROME);
  await rulesRequests[0]!(RULES);
  expireRules();
  await user.goTo(HOME);
  await offerRequests[0]!.answer(card("Rome"));
  expect(user.title()).toBeNull();
});

test("the home page removes the card without waiting for the rules, and coming back asks again", async () => {
  const user = await startInRome();
  expireRules();
  await user.goTo(HOME);
  expect(user.title()).toBeNull();
  await rulesRequests[1]!(RULES);
  await user.goTo(ROME);
  expect(offerRequests).toHaveLength(2);
});

test("leaving before the first rules arrive asks for nothing", async () => {
  const user = start();
  await user.goTo(ROME);
  await user.goTo(HOME);
  for (const answer of rulesRequests) await answer(RULES);
  expect(offerRequests).toEqual([]);
});

test("a reload removes the card and asks again", async () => {
  const user = await startInRome();
  await user.goTo(ROME, true);
  expect(user.title()).toBeNull();
  expect(offerRequests).toHaveLength(2);
});

test("rules that no longer list the site remove the card", async () => {
  const user = await startInRome();
  expireRules();
  await user.goTo(ROME_SORTED);
  await rulesRequests[1]!({ offers: [] });
  expect(user.title()).toBeNull();
  expect(offerRequests).toHaveLength(1);
});

test("failing to get the rules keeps the card for the same search, and gives no new one", async () => {
  const user = await startInRome();
  expireRules();
  await user.goTo(ROME_SORTED);
  await rulesRequests[1]!(new TypeError("Failed to fetch"));
  expect(user.title()).toBe("Rome");
  await user.goTo(PARIS);
  await rulesRequests[2]!(new TypeError("Failed to fetch"));
  expect(user.title()).toBeNull();
  expect(offerRequests).toHaveLength(1);
  expect(warn).toHaveBeenCalledTimes(2);
});
