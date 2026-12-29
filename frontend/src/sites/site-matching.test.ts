import { expect, test } from "vitest";
import type { SiteRule } from "../shared/api";
import { isOnSite, readDetails, startVisit } from "./site-matching";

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

const STAYBOOK = "https://www.staybook.example/search";
const detailsOf = (address: string, vendor = HOTELS.vendors[0]!) => readDetails(address, vendor);

test.each([
  ["https://staybook.example/search?city=Rome", "staybook.example"],
  ["https://www.staybook.example/search?city=Rome", "staybook.example"],
  ["https://m.uk.staybook.example/?city=Rome", "staybook.example"],
  ["https://WWW.StayBook.Example/?city=Rome", "staybook.example"],
  ["https://www.agodo.example:8443/?place=Rome", "agodo.example"],
])("%s matches, and gives the domain as listed", (address, domain) => {
  expect(isOnSite(address, domain)).toBe(true);
  const visit = startVisit(address, [HOTELS]);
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
  expect(isOnSite(address, "staybook.example")).toBe(false);
  expect(startVisit(address, [HOTELS])).toBeNull();
});

test("each vendor's own names are mapped to ours", () => {
  const expected = { dest: "Rome", checkin: "2027-01-08", checkout: "2027-01-10", adults: "2" };
  expect(
    detailsOf("https://www.staybook.example/search?city=Rome&from=2027-01-08&to=2027-01-10&guests=2"),
  ).toEqual(expected);
  expect(
    detailsOf("https://www.agodo.example/search?place=Rome&arrive=2027-01-08&leave=2027-01-10&adults=2", HOTELS.vendors[1]),
  ).toEqual(expected);
  expect(detailsOf("https://shop.example/?s=42", SHOES.vendors[0])).toEqual({ size: "42" });
});

test.each([
  ["missing", "city=Rome"],
  ["empty", "city=Rome&guests="],
  ["repeated", "city=Rome&guests=2&guests=3"],
])("a %s parameter is left out", (_case, query) => {
  expect(detailsOf(`https://staybook.example/?${query}`)).toEqual({ dest: "Rome" });
});

test("a listed site without any known parameter gives no details", () => {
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

test("a visit keeps the offer, the site as listed, and the details", () => {
  expect(startVisit(`${STAYBOOK}?city=Rome&guests=2`, [SHOES, HOTELS])).toEqual({
    offerId: "hotels",
    vendor: HOTELS.vendors[0],
    details: { dest: "Rome", adults: "2" },
  });
});

test.each([
  ["on the home page", ""],
  ["missing", "guests=2"],
  ["empty", "city=&guests=2"],
  ["repeated", "city=Rome&city=Paris&guests=2"],
  ["under another site's name", "place=Rome"],
])("nothing starts without a must_have detail: %s", (_case, query) => {
  expect(startVisit(`${STAYBOOK}?${query}`, [HOTELS])).toBeNull();
});

test("every must_have detail is needed", () => {
  const rules = [{ ...HOTELS, must_have: ["dest", "adults"] }];
  expect(startVisit(`${STAYBOOK}?city=Rome`, rules)).toBeNull();
  expect(startVisit(`${STAYBOOK}?city=Rome&guests=2`, rules)).not.toBeNull();
});

test("the highest priority wins, and equal priorities keep their order", () => {
  const rule = (offer_id: string, priority: number) => ({ ...HOTELS, offer_id, priority });
  const rules = [rule("low", 1), rule("first", 5), rule("second", 5)];
  expect(startVisit(`${STAYBOOK}?city=Rome`, rules)?.offerId).toBe("first");
});

test("an offer without its must_have details doesn't stop a lower one", () => {
  const picky = { ...HOTELS, offer_id: "picky", priority: 99, must_have: ["checkin"] };
  expect(startVisit(`${STAYBOOK}?city=Rome`, [HOTELS, picky])?.offerId).toBe("hotels");
});

test("if two listed domains fit, the first one is used", () => {
  const vendors = [
    { domain: "uk.shop.example", gather_info_seconds: 60, fields: { size: "uk" } },
    { domain: "shop.example", gather_info_seconds: 60, fields: { size: "s" } },
  ];
  expect(startVisit("https://uk.shop.example/?uk=8&s=42", [{ ...SHOES, vendors }])).toEqual({
    offerId: "shoes",
    vendor: vendors[0],
    details: { size: "8" },
  });
});
