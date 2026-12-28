import { requestSiteOffer } from "../shared/api";
import { createOfferCard } from "../shared/card";
import { element } from "../shared/dom";
import { currentUserId, newId } from "../shared/ids";
import { findMatches } from "./site-matching";
import { currentSiteRules } from "./site-rules";

/**
 * Stands in for the script our browser would add to every page. Shows an offer in a panel
 * beside the page if the address fits one. A problem here must never break the page itself.
 */
export async function showSiteOffer(address: string): Promise<void> {
  try {
    const matches = findMatches(address, await currentSiteRules());
    const conversationId = newId();
    for (const match of matches) {
      const card = await requestSiteOffer(currentUserId(), conversationId, match);
      if (card) {
        const panel = element("aside", "offer-panel", element("p", "", "Offer from your browser"), createOfferCard(card));
        panel.ariaLabel = "Offer from your browser";
        document.body.append(panel);
        return;
      }
    }
  } catch (error) {
    console.warn("No offer shown:", error);
  }
}
