import type { SiteMatch, SiteRule } from "../shared/api";

/**
 * Finds the offers that fit an address, highest priority first. This runs in the browser so
 * that our server never learns which sites the user visits.
 */
export function findMatches(address: string, rules: SiteRule[]): SiteMatch[] {
  if (!URL.canParse(address)) return [];
  const { hostname, searchParams } = new URL(address);

  const matches: SiteMatch[] = [];
  for (const rule of [...rules].sort((a, b) => b.priority - a.priority)) {
    const vendor = rule.vendors.find(({ domain }) => isOnDomain(hostname, domain));
    if (!vendor) continue;
    const details = readDetails(searchParams, vendor.fields);
    // Without these, such as on a site's home page, we don't know yet what the user wants.
    if (!rule.must_have.every((name) => name in details)) continue;
    matches.push({ offer_id: rule.offer_id, domain: vendor.domain, details });
  }
  return matches;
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
