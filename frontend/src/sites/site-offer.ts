import { type Card, requestSiteOffer, type SiteMatch } from "../shared/api";
import { newId } from "../shared/ids";

/**
 * Asks for each match in turn until one gives an offer. Every card returned counts as shown,
 * so this stops asking once `isOutdated` says the user has moved on.
 */
export async function requestFirstOffer(
  matches: SiteMatch[],
  userId: string,
  isOutdated: () => boolean,
): Promise<Card | null> {
  const conversationId = newId(); // no chat is involved, so each round of asking gets its own
  for (const match of matches) {
    if (isOutdated()) return null;
    const card = await requestSiteOffer(userId, conversationId, match);
    if (card) return card;
  }
  return null;
}
