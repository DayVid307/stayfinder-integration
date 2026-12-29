import { getSiteRules, type SiteRule } from "../shared/api";

export const SITE_RULES_MAX_AGE_MS = 60_000;
const STORAGE_KEY = "site_rules_v3"; // v3: lists saved before `gather_info_seconds` existed are ignored

/** The site rules, fetched at most about once a minute rather than on every page visit. */
export async function currentSiteRules(): Promise<SiteRule[]> {
  const saved = readSaved();
  if (saved) return saved;
  const rules = await getSiteRules();
  save(rules);
  return rules;
}

/** The saved rules, or null if there are none, they are too old, or they can't be read. */
function readSaved(): SiteRule[] | null {
  try {
    const { savedAt, rules } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    const age = Date.now() - savedAt;
    // The age is negative if the computer's clock was turned back.
    const fresh = age >= 0 && age < SITE_RULES_MAX_AGE_MS;
    return fresh && Array.isArray(rules) ? rules : null;
  } catch {
    return null;
  }
}

function save(rules: SiteRule[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), rules }));
  } catch {
    // Storage is full or blocked. These rules still work; the next page fetches them again.
  }
}
