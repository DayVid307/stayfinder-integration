import { useEffect, useRef, useState } from "react";
import { type Card, requestSiteOffer } from "../shared/api";
import { newId } from "../shared/ids";
import { isOnSite, readDetails, startVisit, type Visit } from "./site-matching";
import { currentSiteRules } from "./site-rules";

/**
 * The website offer for the site the user is on. Call `checkAddress` on every address change.
 * A search on a listed site starts a timer, and `card` is set when it ends. Leaving the site
 * forgets everything except that the user dismissed an offer there.
 */
export function useSiteOffer(userId: string) {
  const [card, setCard] = useState<Card | null>(null);
  const visit = useRef<Visit | null>(null); // null until a search starts the timer
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dismissedDomains = useRef<string[]>([]); // kept until the real page is reloaded
  const lastCheck = useRef<Promise<void>>(Promise.resolve());
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false; // React's StrictMode runs the cleanup once and then continues
    return () => {
      closed.current = true;
      clearTimeout(timer.current);
    };
  }, []);

  /**
   * Handles addresses one at a time and in order, so a search made while the rules are loading
   * isn't lost. Leaving never has to wait: only an address outside a visit waits for the rules.
   * So during a visit the queue is empty, and the address that ends it is handled at once.
   */
  function checkAddress(address: string): void {
    lastCheck.current = lastCheck.current
      .then(() => handleAddress(address))
      .catch((error) => console.warn("No site rules, so this address is ignored:", error));
  }

  async function handleAddress(address: string): Promise<void> {
    if (visit.current && isOnSite(address, visit.current.vendor.domain)) {
      Object.assign(visit.current.details, readDetails(address, visit.current.vendor));
      return;
    }
    endVisit(); // outside the site, so forget it now, before waiting for the rules
    if (dismissedDomains.current.some((domain) => isOnSite(address, domain))) return;

    const newVisit = startVisit(address, await currentSiteRules());
    if (!newVisit || closed.current) return;
    visit.current = newVisit;
    timer.current = setTimeout(() => askForOffer(newVisit), newVisit.vendor.gather_info_seconds * 1000);
  }

  /** Runs once per visit. Without an offer the visit goes on, so nothing more is asked in it. */
  async function askForOffer(askedFor: Visit): Promise<void> {
    const { offerId, vendor, details } = askedFor;
    try {
      const newCard = await requestSiteOffer(
        userId,
        newId(), // the conversation ID: no chat is involved, so every website offer gets its own
        { offer_id: offerId, domain: vendor.domain, details },
      );
      // Ignored if the user has left. Comparing domains isn't enough: they may have left and come
      // back, which is a new visit on the same domain.
      if (visit.current === askedFor) setCard(newCard);
    } catch (error) {
      // A problem with our offer must never break the site's page.
      console.warn("No website offer:", error);
    }
  }

  function endVisit(): void {
    visit.current = null;
    clearTimeout(timer.current);
    setCard(null);
  }

  function dismiss(): void {
    if (visit.current) dismissedDomains.current.push(visit.current.vendor.domain);
    endVisit();
  }

  return { card, checkAddress, dismiss };
}
