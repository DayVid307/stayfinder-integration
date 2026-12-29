import { expect, test } from "vitest";
import type { SiteRule } from "../shared/api";
import { addDetails, startPendingOffer } from "./pending-offer";

const HOTELS: SiteRule = {
  offer_id: "hotels",
  priority: 10,
  must_have: ["dest"],
  vendors: [
    {
      domain: "staybook.example",
      gather_info_seconds: 15,
      fields: { dest: "city", checkin: "from", adults: "guests" },
    },
    {
      domain: "agodo.example",
      gather_info_seconds: 60,
      fields: { dest: "place", checkin: "arrive", adults: "adults" },
    },
  ],
};
const STAYBOOK = "https://www.staybook.example/search";
const AGODO = "https://www.agodo.example/search";

const start = (address: string, rules = [HOTELS], blockedDomain: string | null = null) =>
  startPendingOffer(address, rules, blockedDomain);

test("a search starts with the site's own domain, seconds and details", () => {
  expect(start(`${AGODO}?place=Rome&adults=2`)).toEqual({
    rule: HOTELS,
    startDomain: "agodo.example",
    lastDomain: "agodo.example",
    seconds: 60,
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
  expect(start(`${STAYBOOK}?${query}`)).toBeNull();
});

test("every must_have detail is needed", () => {
  const rules = [{ ...HOTELS, must_have: ["dest", "adults"] }];
  expect(start(`${STAYBOOK}?city=Rome`, rules)).toBeNull();
  expect(start(`${STAYBOOK}?city=Rome&guests=2`, rules)).not.toBeNull();
});

test("nothing starts on a site that isn't listed, or on the new tab page", () => {
  expect(start("https://other.example/?city=Rome")).toBeNull();
  expect(start("")).toBeNull();
});

test("the highest priority wins, and equal priorities keep their order", () => {
  const rule = (offer_id: string, priority: number) => ({ ...HOTELS, offer_id, priority });
  const rules = [rule("low", 1), rule("first", 5), rule("second", 5)];
  expect(start(`${STAYBOOK}?city=Rome`, rules)?.rule.offer_id).toBe("first");
});

test("an offer without its must_have details doesn't stop a lower one", () => {
  const picky = { ...HOTELS, offer_id: "picky", priority: 99, must_have: ["checkin"] };
  expect(start(`${STAYBOOK}?city=Rome`, [HOTELS, picky])?.rule.offer_id).toBe("hotels");
});

test("a blocked domain starts nothing for any offer, and other domains still do", () => {
  const rules = [HOTELS, { ...HOTELS, offer_id: "other", priority: 1 }];
  expect(start(`${STAYBOOK}?city=Rome`, rules, "staybook.example")).toBeNull();
  expect(start(`${AGODO}?place=Rome`, rules, "staybook.example")).not.toBeNull();
});

test("the latest value wins, a missing one keeps the earlier value, and the start gets the credit", () => {
  const rome = start(`${STAYBOOK}?city=Rome&from=2027-01-08&guests=2`)!;
  expect(addDetails(rome, `${AGODO}?place=Paris&adults=3`)).toEqual({
    ...rome,
    lastDomain: "agodo.example",
    details: { dest: "Paris", checkin: "2027-01-08", adults: "3" },
  });
});

test("an address with only an optional detail counts too", () => {
  const rome = start(`${STAYBOOK}?city=Rome`)!;
  const { details, lastDomain } = addDetails(rome, `${AGODO}?arrive=2027-01-08`);
  expect(details).toEqual({ dest: "Rome", checkin: "2027-01-08" });
  expect(lastDomain).toBe("agodo.example");
});

test.each(["https://www.agodo.example/", "https://other.example/?city=Oslo", ""])(
  "an address without details changes nothing: %j",
  (address) => {
    const rome = start(`${STAYBOOK}?city=Rome`)!;
    expect(addDetails(rome, address)).toEqual(rome);
  },
);
