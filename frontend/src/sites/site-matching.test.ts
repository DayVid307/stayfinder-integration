import { expect, test } from "vitest";
import type { SiteRule } from "../shared/api";
import { findMatches } from "./site-matching";

// Copied by hand from config/offers.yaml, so an edit there does not change these tests.
const HOTELS: SiteRule = {
  offer_id: "hotels",
  priority: 10,
  must_have: ["dest"],
  vendors: [
    { domain: "staybook.example", fields: { dest: "city", checkin: "from", checkout: "to", adults: "guests" } },
    { domain: "agodo.example", fields: { dest: "place", checkin: "arrive", checkout: "leave", adults: "adults" } },
  ],
};
// An invented offer, to show that matching isn't written for hotels.
const SHOES: SiteRule = {
  offer_id: "shoes",
  priority: 5,
  must_have: ["size"],
  vendors: [{ domain: "shop.example", fields: { size: "s" } }],
};

const detailsOf = (address: string, rule = HOTELS) => findMatches(address, [rule])[0]?.details;

test.each([
  ["https://staybook.example/search?city=Rome", "staybook.example"],
  ["https://www.staybook.example/search?city=Rome", "staybook.example"],
  ["https://m.uk.staybook.example/?city=Rome", "staybook.example"],
  ["https://WWW.StayBook.Example/?city=Rome", "staybook.example"],
  ["https://www.agodo.example:8443/?place=Rome", "agodo.example"],
])("%s matches, and gives the domain as listed", (address, domain) => {
  expect(findMatches(address, [HOTELS])).toEqual([{ offer_id: "hotels", domain, details: { dest: "Rome" } }]);
});

test.each([
  "https://notstaybook.example/?city=Rome",
  "https://staybook.example.other.example/?city=Rome",
  "https://example/?city=Rome",
  "https://other.example/staybook.example?site=staybook.example&city=Rome",
  "https://staybook.example@other.example/?city=Rome",
  "about:blank",
  "not an address",
  "",
])("%j doesn't match", (address) => {
  expect(findMatches(address, [HOTELS])).toEqual([]);
});

test("each vendor's own names are mapped to ours", () => {
  const expected = { dest: "Rome", checkin: "2027-01-08", checkout: "2027-01-10", adults: "2" };
  expect(
    detailsOf("https://www.staybook.example/search?city=Rome&from=2027-01-08&to=2027-01-10&guests=2"),
  ).toEqual(expected);
  expect(
    detailsOf("https://www.agodo.example/search?place=Rome&arrive=2027-01-08&leave=2027-01-10&adults=2"),
  ).toEqual(expected);
  expect(detailsOf("https://shop.example/?s=42", SHOES)).toEqual({ size: "42" });
});

test.each([
  ["missing", "city=Rome"],
  ["empty", "city=Rome&guests="],
  ["repeated", "city=Rome&guests=2&guests=3"],
])("a %s parameter is left out", (_case, query) => {
  expect(detailsOf(`https://staybook.example/?${query}`)).toEqual({ dest: "Rome" });
});

test.each([
  ["on the home page", ""],
  ["missing", "guests=2"],
  ["empty", "city=&guests=2"],
  ["repeated", "city=Rome&city=Paris&guests=2"],
  ["under another site's name", "place=Rome"],
])("no match without a must_have detail: %s", (_case, query) => {
  expect(findMatches(`https://staybook.example/?${query}`, [HOTELS])).toEqual([]);
});

test("every must_have detail is needed", () => {
  const rule = { ...HOTELS, must_have: ["dest", "adults"] };
  expect(findMatches("https://staybook.example/?city=Rome", [rule])).toEqual([]);
  expect(findMatches("https://staybook.example/?city=Rome&guests=2", [rule])).toHaveLength(1);
});

test("nothing else in the address is included", () => {
  const address = "https://user:pass@staybook.example/private?city=Rome&session=secret&dest=Oslo#part";
  expect(findMatches(address, [HOTELS])).toEqual([
    { offer_id: "hotels", domain: "staybook.example", details: { dest: "Rome" } },
  ]);
});

test.each(["S%C3%A3o%20Paulo", "S%C3%A3o+Paulo", "São Paulo"])("%s is decoded", (city) => {
  expect(detailsOf(`https://staybook.example/?city=${city}`)).toEqual({ dest: "São Paulo" });
});

test("matches are ordered by priority, and equal priorities keep their order", () => {
  const rule = (offer_id: string, priority: number) => ({ ...SHOES, offer_id, priority });
  const rules = [rule("low", 1), rule("first", 5), rule("high", 9), rule("second", 5)];
  const ids = findMatches("https://shop.example/?s=42", rules).map((match) => match.offer_id);
  expect(ids).toEqual(["high", "first", "second", "low"]);
});

test("an offer matches once, with the first vendor listed", () => {
  const rule = {
    ...SHOES,
    vendors: [
      { domain: "uk.shop.example", fields: { size: "uk" } },
      { domain: "shop.example", fields: { size: "s" } },
    ],
  };
  expect(findMatches("https://uk.shop.example/?uk=8&s=42", [rule])).toEqual([
    { offer_id: "shoes", domain: "uk.shop.example", details: { size: "8" } },
  ]);
});
