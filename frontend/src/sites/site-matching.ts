import type { SiteRule, Vendor } from "../shared/api";

/** What an address on a listed site tells us. `details` is empty on a home page. */
export interface SiteVisit {
  vendor: Vendor;
  details: Record<string, string>;
}

/**
 * Reads an address for one offer, or gives null if the site isn't listed for it. This runs in
 * the browser so that our server never learns which sites the user visits.
 */
export function readVisit(address: string, rule: SiteRule): SiteVisit | null {
  if (!URL.canParse(address)) return null;
  const { hostname, searchParams } = new URL(address);
  const vendor = rule.vendors.find(({ domain }) => isOnDomain(hostname, domain));
  return vendor ? { vendor, details: readDetails(searchParams, vendor.fields) } : null;
}

/** True for the domain and its subdomains. The dot keeps out names that only end the same way. */
function isOnDomain(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** Reads only the parameters named in the rules. Nothing else in the address is used. */
function readDetails(parameters: URLSearchParams, fields: Record<string, string>): Record<string, string> {
  const details: Record<string, string> = {};
  for (const [name, parameter] of Object.entries(fields)) {
    const values = parameters.getAll(parameter);
    // Left out when missing, empty or repeated, so we never guess.
    if (values.length === 1 && values[0]) details[name] = values[0];
  }
  return details;
}
