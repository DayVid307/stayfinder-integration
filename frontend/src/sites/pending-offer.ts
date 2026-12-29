import type { SiteRule } from "../shared/api";
import { readVisit } from "./site-matching";

/** An offer whose timer is running, with the details collected so far. */
export interface PendingOffer {
  rule: SiteRule; // as it was when the timer started
  startDomain: string; // gets the credit for the offer
  lastDomain: string; // the last one that gave a detail
  seconds: number; // how long the timer runs
  details: Record<string, string>;
}

/**
 * The offer to start a timer for, or null. The address must be on a listed site and have the
 * offer's `must_have` details. If several offers fit, the highest priority wins.
 */
export function startPendingOffer(
  address: string,
  rules: SiteRule[],
  blockedDomain: string | null,
): PendingOffer | null {
  for (const rule of [...rules].sort((a, b) => b.priority - a.priority)) {
    const visit = readVisit(address, rule);
    if (!visit || visit.vendor.domain === blockedDomain) continue;
    // Without these, such as on a site's home page, we don't know yet what the user wants.
    if (!rule.must_have.every((name) => name in visit.details)) continue;
    const { domain, gather_info_seconds } = visit.vendor;
    return {
      rule,
      startDomain: domain,
      lastDomain: domain,
      seconds: gather_info_seconds,
      details: visit.details,
    };
  }
  return null;
}

/**
 * Adds what a later address says. The latest value of each detail wins, and a detail that is
 * missing there keeps its earlier value. Any site listed for the same offer counts.
 */
export function addDetails(pending: PendingOffer, address: string): PendingOffer {
  const visit = readVisit(address, pending.rule);
  if (!visit || Object.keys(visit.details).length === 0) return pending;
  return {
    ...pending,
    lastDomain: visit.vendor.domain,
    details: { ...pending.details, ...visit.details },
  };
}
