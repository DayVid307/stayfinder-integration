import { useEffect, useRef, useState } from "react";
import { type Card, requestSiteOffer } from "../shared/api";
import { newId } from "../shared/ids";
import { addDetails, type PendingOffer, startPendingOffer } from "./pending-offer";
import { currentSiteRules } from "./site-rules";

/** There is only one of these per user, so there is never a second timer or a second offer. */
type State =
  // No timer and no offer. A search can start a timer, except on the blocked domain: the last
  // one used for the previous offer, so that the same site doesn't bring it back.
  | { phase: "ready"; blockedDomain: string | null }
  // The timer is running, and searches add details.
  | { phase: "collecting"; pending: PendingOffer }
  // The timer has ended. We are waiting for the server's answer, or the offer is visible.
  | { phase: "offering"; pending: PendingOffer };

/**
 * The website offer for this user, wherever they are in the browser. Call `checkAddress` on
 * every address change. A search on a listed site starts a timer, and `card` is set after it.
 */
export function useSiteOffer(userId: string) {
  const [card, setCard] = useState<Card | null>(null);
  const state = useRef<State>({ phase: "ready", blockedDomain: null });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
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
   * Each check waits for the one before it, because getting the rules can take a moment. So no
   * search is lost or handled in the wrong order. The rules request gives up after 10 seconds.
   */
  function checkAddress(address: string): void {
    lastCheck.current = lastCheck.current
      .then(() => handleAddress(address))
      .catch((error) => console.warn("No site rules, so this address is ignored:", error));
  }

  async function handleAddress(address: string): Promise<void> {
    const now = state.current;
    if (now.phase === "offering") return;
    if (now.phase === "collecting") {
      // Uses the rules the timer started with, so there is nothing to wait for.
      state.current = { phase: "collecting", pending: addDetails(now.pending, address) };
      return;
    }

    const rules = await currentSiteRules();
    const pending = startPendingOffer(address, rules, now.blockedDomain);
    if (!pending || closed.current) return;
    state.current = { phase: "collecting", pending };
    timer.current = setTimeout(askForOffer, pending.seconds * 1000);
  }

  /** Runs once, when the timer ends. */
  async function askForOffer(): Promise<void> {
    if (state.current.phase !== "collecting") return;
    const { pending } = state.current;
    state.current = { phase: "offering", pending };
    try {
      const newCard = await requestSiteOffer(
        userId,
        newId(), // the conversation ID: no chat is involved, so every website offer gets its own
        { offer_id: pending.rule.offer_id, domain: pending.startDomain, details: pending.details },
      );
      if (newCard) setCard(newCard);
      else finishOffer();
    } catch (error) {
      // A problem with our offer must never break the site's page.
      console.warn("No website offer:", error);
      finishOffer();
    }
  }

  /** After a dismissal, a refusal or a failed request. */
  function finishOffer(): void {
    if (state.current.phase !== "offering") return;
    state.current = { phase: "ready", blockedDomain: state.current.pending.lastDomain };
    setCard(null);
  }

  return { card, checkAddress, dismiss: finishOffer };
}
