import { beforeEach, expect, test, vi } from "vitest";
import type { Card, SiteRule } from "../shared/api";
import { findSiteOffer } from "./site-offer";

// The network is the only thing replaced, so these tests see exactly what is sent.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

const rule = (offer_id: string, priority: number): SiteRule => ({
  offer_id,
  priority,
  vendors: [{ domain: "shop.example", fields: { size: "s" } }],
});
const CARD: Card = {
  shown_id: "shown-1",
  offer_id: "shoes",
  title: "Shoes",
  button: "See shoes",
  details: [{ name: "size", label: "Size", type: "number", required: true, value: "42" }],
};
const offer = (value: Card | null) => Response.json({ offer: value });

const ADDRESS = "https://www.shop.example/private/page?s=42&session=secret#part";
const find = (address = ADDRESS, hasLeft = () => false) => findSiteOffer(address, "user-1", hasLeft);

const calls = () =>
  fetchMock.mock.calls.map(([path, options]) => [
    options?.method,
    path,
    options?.body && JSON.parse(String(options.body)),
  ]);
const requests = () => calls().slice(1).map(([, , body]) => body);
const offerIds = () => requests().map((body) => body.offer_id);

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValueOnce(Response.json({ offers: [rule("low", 1), rule("high", 9)] }));
  warn.mockClear();
  localStorage.clear();
});

test("returns the card, and sends only what is needed", async () => {
  fetchMock.mockResolvedValueOnce(offer(CARD));
  expect(await find()).toEqual(CARD);
  expect(calls()).toEqual([
    ["GET", "/api/site-rules", undefined],
    [
      "POST",
      "/api/offers/site",
      {
        user_id: "user-1",
        conversation_id: expect.stringMatching(/^[0-9a-f]{32}$/),
        offer_id: "high",
        domain: "shop.example",
        details: { size: "42" },
      },
    ],
  ]);
});

test("a site that isn't listed makes no offer request", async () => {
  expect(await find("https://notshop.example/?s=42")).toBeNull();
  expect(calls()).toEqual([["GET", "/api/site-rules", undefined]]);
});

test("moves on to the next match when there is no card, in the same conversation", async () => {
  fetchMock.mockResolvedValueOnce(offer(null)).mockResolvedValueOnce(offer(CARD));
  expect(await find()).toEqual(CARD);
  expect(offerIds()).toEqual(["high", "low"]);
  expect(requests()[0].conversation_id).toBe(requests()[1].conversation_id);
});

test("no card for any match gives no offer", async () => {
  fetchMock.mockResolvedValueOnce(offer(null)).mockResolvedValueOnce(offer(null));
  expect(await find()).toBeNull();
  expect(offerIds()).toEqual(["high", "low"]);
  expect(warn).not.toHaveBeenCalled();
});

test("each visit is its own conversation", async () => {
  fetchMock.mockImplementation(async () => offer(CARD));
  await find();
  await find();
  expect(requests()[0].conversation_id).not.toBe(requests()[1].conversation_id);
});

test("stops asking once the user has left", async () => {
  let left = false;
  fetchMock.mockImplementationOnce(async () => {
    left = true;
    return offer(null);
  });
  expect(await find(ADDRESS, () => left)).toBeNull();
  expect(offerIds()).toEqual(["high"]);
});

test("asks for nothing when the user leaves before the rules arrive", async () => {
  expect(await find(ADDRESS, () => true)).toBeNull();
  expect(offerIds()).toEqual([]);
});

test.each([
  ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["an error status", () => Promise.resolve(new Response("Internal Server Error", { status: 500 }))],
  ["a reply that isn't JSON", () => Promise.resolve(new Response("<html>"))],
])("a failed offer request stops there: %s", async (_case, reply) => {
  fetchMock.mockImplementation(reply);
  expect(await find()).toBeNull();
  expect(offerIds()).toEqual(["high"]);
  expect(warn).toHaveBeenCalledTimes(1);
});

test("failing to get the rules gives no offer", async () => {
  fetchMock.mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
  expect(await find()).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
