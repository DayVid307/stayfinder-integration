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
