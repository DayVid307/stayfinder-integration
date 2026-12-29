import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getSiteRules, type SiteRule } from "../shared/api";
import { currentSiteRules, SITE_RULES_MAX_AGE_MS } from "./site-rules";

vi.mock("../shared/api");
const rule = (offer_id: string): SiteRule => ({ offer_id, priority: 1, must_have: [], vendors: [] });
const OLD = [rule("old")];
const NEW = [rule("new")];
const START = new Date("2027-01-08T12:00:00Z").getTime();

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  localStorage.clear();
  vi.mocked(getSiteRules).mockReset().mockResolvedValueOnce(OLD).mockResolvedValue(NEW);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test("the rules are kept for 60 seconds, then fetched again", async () => {
  expect(SITE_RULES_MAX_AGE_MS).toBe(60_000);
  expect(await currentSiteRules()).toEqual(OLD);
  vi.setSystemTime(START + 59_999);
  expect(await currentSiteRules()).toEqual(OLD);
  expect(getSiteRules).toHaveBeenCalledTimes(1);

  vi.setSystemTime(START + 60_000);
  expect(await currentSiteRules()).toEqual(NEW);
  expect(getSiteRules).toHaveBeenCalledTimes(2);
});

test("rules saved in the future are not used", async () => {
  await currentSiteRules();
  vi.setSystemTime(START - 1);
  expect(await currentSiteRules()).toEqual(NEW);
});

test.each(["not JSON", "null", "{}", "[]", `{"savedAt":${START}}`, `{"savedAt":"soon","rules":[]}`])(
  "unreadable saved data counts as no list: %s",
  async (saved) => {
    await currentSiteRules();
    const key = localStorage.key(0)!;
    localStorage.setItem(key, saved);
    expect(await currentSiteRules()).toEqual(NEW);
  },
);

test("a list saved before gather_info_seconds existed is not used", async () => {
  const old = [{ offer_id: "old", priority: 1, must_have: [], vendors: [] }];
  localStorage.setItem("site_rules_v2", JSON.stringify({ savedAt: START, rules: old }));
  await currentSiteRules();
  expect(getSiteRules).toHaveBeenCalledTimes(1);
});

test("a failed fetch is passed on, even with an expired list", async () => {
  await currentSiteRules();
  vi.setSystemTime(START + SITE_RULES_MAX_AGE_MS);
  vi.mocked(getSiteRules).mockRejectedValue(new Error("offline"));
  await expect(currentSiteRules()).rejects.toThrow("offline");
});

test("the fetched rules are used when storage is blocked", async () => {
  const blocked = () => {
    throw new Error("blocked");
  };
  vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
  expect(await currentSiteRules()).toEqual(OLD);
});
