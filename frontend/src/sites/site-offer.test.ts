import { beforeEach, expect, test, vi } from "vitest";
import type { Card, SiteMatch } from "../shared/api";
import { requestFirstOffer } from "./site-offer";

// The network is the only thing replaced, so these tests see exactly what is sent.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
beforeEach(() => void fetchMock.mockReset());

const match = (offer_id: string): SiteMatch => ({
  offer_id,
  domain: "shop.example",
  details: { size: "42" },
});
const MATCHES = [match("high"), match("low")];
const CARD: Card = {
  shown_id: "shown-1",
  offer_id: "shoes",
  title: "Shoes",
  button: "See shoes",
  details: [{ name: "size", label: "Size", type: "number", required: true, value: "42" }],
};
const offer = (value: Card | null) => Response.json({ offer: value });
const ask = (isOutdated = () => false) => requestFirstOffer(MATCHES, "user-1", isOutdated);
const requests = () => fetchMock.mock.calls.map(([, options]) => JSON.parse(String(options?.body)));
const offerIds = () => requests().map((body) => body.offer_id);

test("stops at the first card", async () => {
  fetchMock.mockResolvedValueOnce(offer(CARD));
  expect(await ask()).toEqual(CARD);
  expect(offerIds()).toEqual(["high"]);
});

test("moves on to the next match when there is no card, in the same conversation", async () => {
  fetchMock.mockResolvedValueOnce(offer(null)).mockResolvedValueOnce(offer(CARD));
  expect(await ask()).toEqual(CARD);
  expect(offerIds()).toEqual(["high", "low"]);
  expect(requests()[0].conversation_id).toBe(requests()[1].conversation_id);
});

test("no card for any match gives no offer", async () => {
  fetchMock.mockImplementation(async () => offer(null));
  expect(await ask()).toBeNull();
  expect(offerIds()).toEqual(["high", "low"]);
});

test("each round of asking is its own conversation", async () => {
  fetchMock.mockImplementation(async () => offer(CARD));
  await ask();
  await ask();
  expect(requests()[0].conversation_id).not.toBe(requests()[1].conversation_id);
});

test("stops asking once it is outdated", async () => {
  let outdated = false;
  fetchMock.mockImplementationOnce(async () => {
    outdated = true;
    return offer(null);
  });
  expect(await ask(() => outdated)).toBeNull();
  expect(offerIds()).toEqual(["high"]);
});

test("a failed request stops there", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(ask()).rejects.toThrow("Failed to fetch");
  expect(offerIds()).toEqual(["high"]);
});
