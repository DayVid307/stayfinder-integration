import type { SiteRule, Vendor } from "../shared/api";

/**
 * What we remember about one visit to one listed site. The visit itself begins when the user
 * arrives, but there is nothing to remember until a search starts the timer. Leaving drops it.
 */
export interface Visit {
  offerId: string;
  vendor: Vendor; // as it was when the timer started
  details: Record<string, string>; // the latest value of each; sent once, when the timer ends
}

/**
 * Decides whether this address starts a timer, and for which offer. It must be on a listed site
 * and have the offer's `must_have` details. If several offers fit, the highest priority wins.
 * This runs in the browser so that our server never learns which sites the user visits.
 */
export function startVisit(address: string, rules: SiteRule[]): Visit | null {
  for (const rule of [...rules].sort((a, b) => b.priority - a.priority)) {
    const vendor = rule.vendors.find(({ domain }) => isOnSite(address, domain));
    if (!vendor) continue;
    const details = readDetails(address, vendor);
    // Without these, such as on a site's home page, we don't know yet what the user wants.
    if (rule.must_have.every((name) => name in details)) {
      return { offerId: rule.offer_id, vendor, details };
    }
  }
  return null;
}

/** True on the domain and its subdomains. The dot keeps out names that only end the same way. */
export function isOnSite(address: string, domain: string): boolean {
  if (!URL.canParse(address)) return false; // such as the new tab page
  const { hostname } = new URL(address);
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** Reads only the parameters named in the rules. Nothing else in the address is used. */
export function readDetails(address: string, { fields }: Vendor): Record<string, string> {
  const parameters = new URL(address).searchParams;
  const details: Record<string, string> = {};
  for (const [name, parameter] of Object.entries(fields)) {
    const values = parameters.getAll(parameter);
    // Left out when missing, empty or repeated, so we never guess.
    if (values.length === 1 && values[0]) details[name] = values[0];
  }
  return details;
}
