import { useRef, useState } from "react";
import type { Card, SiteMatch, SiteRule } from "../shared/api";
import { findMatches } from "./site-matching";
import { requestFirstOffer } from "./site-offer";
import { currentSiteRules } from "./site-rules";

/**
 * The offer for the address the user is on. Call `checkAddress` on every address change.
 *
 * Every offer shown counts towards the user's daily limit, so it asks for one only when the
 * matches change. Sorting the results or opening page 2 doesn't change them.
 * Call it from clicks, not from an effect, because React may run an effect twice.
 */
export function useSiteOffer(userId: string) {
  const [card, setCard] = useState<Card | null>(null);
  const latestCheck = useRef(0);
  const lastRules = useRef<SiteRule[]>([]);
  const lastMatches = useRef<SiteMatch[]>([]); // what `card` is the answer to, even if it is null

  function replaceMatches(matches: SiteMatch[]): void {
    lastMatches.current = matches;
    setCard(null);
  }

  async function checkAddress(address: string, reloading = false): Promise<void> {
    latestCheck.current += 1;
    const thisCheck = latestCheck.current;

    // Getting the current rules can take a moment. The old popup shouldn't stay on the new
    // page until then, so compare with the rules we already have first.
    if (reloading || !isSame(findMatches(address, lastRules.current), lastMatches.current)) {
      replaceMatches([]);
    }

    try {
      const rules = await currentSiteRules();
      if (latestCheck.current !== thisCheck) return; // the user has moved on, and that check decides
      lastRules.current = rules;

      const matches = findMatches(address, rules);
      if (isSame(matches, lastMatches.current)) return; // keep the popup, or the "no offer"
      replaceMatches(matches);

      // Compares the list itself, not the address: an answer is still good after sorting.
      const isOutdated = () => lastMatches.current !== matches;
      const newCard = await requestFirstOffer(matches, userId, isOutdated);
      if (!isOutdated()) setCard(newCard);
    } catch (error) {
      // A problem with our offer must never break the site's page.
      console.warn("No new offer:", error);
    }
  }

  return { card, checkAddress };
}

function isSame(a: SiteMatch[], b: SiteMatch[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
