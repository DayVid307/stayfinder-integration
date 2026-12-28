import { type Card, requestSiteOffer } from "../shared/api";
import { newId } from "../shared/ids";
import { findMatches } from "./site-matching";
import { currentSiteRules } from "./site-rules";

/**
 * Asks for an offer that fits the address, or returns null. Every card returned counts as
 * shown, so this stops asking once `hasLeft` says the user is no longer on the site.
 * A problem here must never break the page itself.
 */
export async function findSiteOffer(
  address: string,
  userId: string,
  hasLeft: () => boolean,
): Promise<Card | null> {
  try {
    const matches = findMatches(address, await currentSiteRules());
    const conversationId = newId();
    for (const match of matches) {
      if (hasLeft()) return null;
      const card = await requestSiteOffer(userId, conversationId, match);
      if (card) return card;
    }
  } catch (error) {
    console.warn("No offer shown:", error);
  }
  return null;
}
