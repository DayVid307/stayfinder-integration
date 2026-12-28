import { beforeEach, expect, test, vi } from "vitest";
import type { Card, SiteRule } from "../shared/api";
import { showSiteOffer } from "./site-offer";

// The network is the only thing replaced, so these tests see exactly what is sent.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

const rule = (offer_id: string, priority: number): SiteRule => ({
  offer_id,
  priority,
  vendors: [{ domain: "shop.example", fields: { size: "s" } }],
});
const card = (title: string): Card => ({
  shown_id: "shown-1",
  offer_id: "shoes",
  title,
  button: "See shoes",
  details: [{ name: "size", label: "Size", type: "number", required: true, value: "42" }],
});
const offer = (value: Card | null) => Response.json({ offer: value });

const ADDRESS = "https://www.shop.example/private/page?s=42&session=secret#part";
const PAGE = "<main>The vendor's page</main>";

const calls = () =>
  fetchMock.mock.calls.map(([path, options]) => [
    options?.method,
    path,
    options?.body && JSON.parse(String(options.body)),
  ]);
const offerIds = () => calls().slice(1).map(([, , body]) => body.offer_id);

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValueOnce(Response.json({ offers: [rule("low", 1), rule("high", 9)] }));
  warn.mockClear();
  localStorage.clear();
  localStorage.setItem("user_id", "user-1");
  document.body.innerHTML = PAGE;
});

test("shows the card beside the page, and sends only what is needed", async () => {
  fetchMock.mockResolvedValueOnce(offer(card("Shoes")));
  await showSiteOffer(ADDRESS);

  expect(document.querySelector("main + aside .offer-card h2")?.textContent).toBe("Shoes");
  expect(document.querySelector("aside a")?.getAttribute("href")).toBe("/go/shown-1?size=42");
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

test("a site that isn't listed makes no offer request and creates no user", async () => {
  localStorage.clear();
  await showSiteOffer("https://notshop.example/?s=42");
  expect(calls()).toEqual([["GET", "/api/site-rules", undefined]]);
  expect(localStorage.getItem("user_id")).toBeNull();
  expect(document.body.innerHTML).toBe(PAGE);
});

test("moves on to the next match when there is no card, in the same conversation", async () => {
  fetchMock.mockResolvedValueOnce(offer(null)).mockResolvedValueOnce(offer(card("Second choice")));
  await showSiteOffer(ADDRESS);
  expect(offerIds()).toEqual(["high", "low"]);
  const [first, second] = calls().slice(1).map(([, , body]) => body.conversation_id);
  expect(first).toBe(second);
  expect(document.querySelectorAll("aside h2")).toHaveLength(1);
  expect(document.querySelector("aside h2")?.textContent).toBe("Second choice");
});

test("no card for any match leaves the page as it was", async () => {
  fetchMock.mockResolvedValueOnce(offer(null)).mockResolvedValueOnce(offer(null));
  await showSiteOffer(ADDRESS);
  expect(offerIds()).toEqual(["high", "low"]);
  expect(document.body.innerHTML).toBe(PAGE);
  expect(warn).not.toHaveBeenCalled();
});

test("each page load is its own conversation", async () => {
  fetchMock.mockImplementation(async () => offer(card("Shoes")));
  await showSiteOffer(ADDRESS);
  await showSiteOffer(ADDRESS);
  const [first, second] = calls().slice(1).map(([, , body]) => body.conversation_id);
  expect(first).not.toBe(second);
});

test.each([
  ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["an error status", () => Promise.resolve(new Response("Internal Server Error", { status: 500 }))],
  ["a reply that isn't JSON", () => Promise.resolve(new Response("<html>"))],
])("a failed offer request stops there and leaves the page as it was: %s", async (_case, reply) => {
  fetchMock.mockImplementation(reply);
  await showSiteOffer(ADDRESS);
  expect(offerIds()).toEqual(["high"]);
  expect(document.body.innerHTML).toBe(PAGE);
  expect(warn).toHaveBeenCalledTimes(1);
});

test("failing to get the rules leaves the page as it was", async () => {
  fetchMock.mockReset().mockRejectedValue(new TypeError("Failed to fetch"));
  await showSiteOffer(ADDRESS);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(document.body.innerHTML).toBe(PAGE);
});
