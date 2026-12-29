import { requestJson } from "./http";

/** Something an offer needs to know. Values are always text: "2027-01-08", "2". */
export interface CardDetail {
  name: string;
  label: string;
  type: "text" | "date" | "number";
  required: boolean;
  value: string | null; // null: the card asks for it
}

export interface Card {
  shown_id: string;
  offer_id: string;
  title: string;
  button: string;
  details: CardDetail[];
}

export interface ChatReply {
  reply: string;
  offer: Card | null;
}

export async function getSuggestions(): Promise<string[]> {
  const { sentences } = await requestJson<{ sentences: string[] }>("/api/chat/suggestions");
  return sentences;
}

export function sendMessage(
  userId: string,
  conversationId: string,
  message: string,
): Promise<ChatReply> {
  return requestJson("/api/chat", { user_id: userId, conversation_id: conversationId, message });
}

/** A listed site. `fields` maps our detail names to the names in the site's addresses. */
export interface Vendor {
  domain: string;
  gather_info_seconds: number; // how long to collect details after a search
  fields: Record<string, string>;
}

/** The sites whose searches lead to an offer. */
export interface SiteRule {
  offer_id: string;
  priority: number;
  must_have: string[]; // details an address needs to start the timer
  vendors: Vendor[];
}

/** An offer that fits the user's searches, with the details found in their addresses. */
export interface SiteMatch {
  offer_id: string;
  domain: string; // where the timer started, as listed in the rules, not the host that was visited
  details: Record<string, string>;
}

export async function getSiteRules(): Promise<SiteRule[]> {
  const { offers } = await requestJson<{ offers: SiteRule[] }>("/api/site-rules");
  return offers;
}

export async function requestSiteOffer(
  userId: string,
  conversationId: string,
  match: SiteMatch,
): Promise<Card | null> {
  const { offer } = await requestJson<{ offer: Card | null }>("/api/offers/site", {
    user_id: userId,
    conversation_id: conversationId,
    offer_id: match.offer_id,
    domain: match.domain,
    details: match.details,
  });
  return offer;
}
