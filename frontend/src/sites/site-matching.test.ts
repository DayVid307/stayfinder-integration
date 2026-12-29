import { expect, test } from "vitest";
import type { SiteRule } from "../shared/api";
import { readVisit } from "./site-matching";

// Copied by hand from config/offers.yaml, so an edit there does not change these tests.
const HOTELS: SiteRule = {
  offer_id: "hotels",
  priority: 10,
  must_have: ["dest"],
  vendors: [
    { domain: "staybook.example", gather_info_seconds: 15, fields: { dest: "city", checkin: "from", checkout: "to", adults: "guests" } },
    { domain: "agodo.example", gather_info_seconds: 15, fields: { dest: "place", checkin: "arrive", checkout: "leave", adults: "adults" } },
  ],
};
// An invented offer, to show that matching isn't written for hotels.
const SHOES: SiteRule = {
  offer_id: "shoes",
  priority: 5,
  must_have: ["size"],
  vendors: [{ domain: "shop.example", gather_info_seconds: 60, fields: { size: "s" } }],
};

const detailsOf = (address: string, rule = HOTELS) => readVisit(address, rule)?.details;

test.each([
  ["https://staybook.example/search?city=Rome", "staybook.example"],
  ["https://www.staybook.example/search?city=Rome", "staybook.example"],
  ["https://m.uk.staybook.example/?city=Rome", "staybook.example"],
  ["https://WWW.StayBook.Example/?city=Rome", "staybook.example"],
  ["https://www.agodo.example:8443/?place=Rome", "agodo.example"],
])("%s matches, and gives the domain as listed", (address, domain) => {
  const visit = readVisit(address, HOTELS);
  expect(visit?.vendor.domain).toBe(domain);
  expect(visit?.details).toEqual({ dest: "Rome" });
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
  expect(readVisit(address, HOTELS)).toBeNull();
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

test("a listed site without any known parameter gives no details, but is still a visit", () => {
  expect(detailsOf("https://staybook.example/")).toEqual({});
  expect(detailsOf("https://staybook.example/?place=Rome")).toEqual({}); // another site's name
});

test("nothing else in the address is included", () => {
  const address = "https://user:pass@staybook.example/private?city=Rome&session=secret&dest=Oslo#part";
  expect(detailsOf(address)).toEqual({ dest: "Rome" });
});

test.each(["S%C3%A3o%20Paulo", "S%C3%A3o+Paulo", "São Paulo"])("%s is decoded", (city) => {
  expect(detailsOf(`https://staybook.example/?city=${city}`)).toEqual({ dest: "São Paulo" });
});

test("if two listed domains fit, the first one is used", () => {
  const rule = {
    ...SHOES,
    vendors: [
      { domain: "uk.shop.example", gather_info_seconds: 60, fields: { size: "uk" } },
      { domain: "shop.example", gather_info_seconds: 60, fields: { size: "s" } },
    ],
  };
  expect(readVisit("https://uk.shop.example/?uk=8&s=42", rule)).toEqual({
    vendor: rule.vendors[0],
    details: { size: "8" },
  });
});
