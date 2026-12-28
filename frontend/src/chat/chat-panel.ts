import { getSuggestions, sendMessage } from "../shared/api";
import { createOfferCard } from "../shared/card";
import { element } from "../shared/dom";

const MAX_MESSAGE_LENGTH = 2000; // the server refuses longer messages

export function createChatPanel(userId: string, conversationId: string): HTMLElement {
  const messages = element("div", "messages");
  messages.role = "log"; // screen readers announce new messages
  messages.ariaLabel = "Conversation";
  messages.tabIndex = 0; // lets the keyboard scroll it

  const suggestions = element("div", "suggestions");

  const input = element("input");
  input.type = "text";
  input.maxLength = MAX_MESSAGE_LENGTH;
  input.autocomplete = "off";
  const sendButton = element("button", "", "Send");
  const form = element("form", "message-form", element("label", "", "Message", input), sendButton);

  let waiting = false;

  function setWaiting(value: boolean): void {
    waiting = value;
    for (const button of [sendButton, ...suggestions.querySelectorAll("button")]) {
      button.disabled = value;
    }
  }

  function addMessage(className: string, content: Node | string): HTMLElement {
    const message = element("div", `message ${className}`, content);
    messages.append(message);
    messages.scrollTop = messages.scrollHeight;
    return message;
  }

  /** Returns whether the message got an answer. */
  async function send(text: string): Promise<boolean> {
    setWaiting(true);
    addMessage("from-user", text);
    const thinking = addMessage("from-assistant", "Thinking...");
    try {
      const { reply, offer } = await sendMessage(userId, conversationId, text);
      thinking.remove();
      addMessage("from-assistant", reply);
      if (offer) addMessage("with-offer", createOfferCard(offer));
      return true;
    } catch {
      thinking.remove();
      addMessage("from-assistant error", "Couldn't reach the server. Please try again.");
      return false;
    } finally {
      setWaiting(false);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault(); // the browser would reload the page
    const text = input.value.trim();
    if (waiting || !text) return;
    input.value = "";
    input.focus();
    const answered = await send(text);
    // Give the text back to try again, unless something new was typed meanwhile.
    if (!answered && !input.value) input.value = text;
  });

  async function showSuggestions(): Promise<void> {
    try {
      const sentences = await getSuggestions();
      if (sentences.length === 0) return;
      const buttons = sentences.map((sentence) => {
        const button = element("button", "", sentence);
        button.type = "button";
        button.disabled = waiting;
        button.addEventListener("click", () => {
          input.focus(); // the clicked button is disabled while waiting and would lose focus
          void send(sentence);
        });
        return button;
      });
      suggestions.append(element("p", "", "Try one of these:"), ...buttons);
    } catch {
      suggestions.append(element("p", "", "Couldn't load the examples. Refresh the page to try again."));
    }
  }

  void showSuggestions();
  return element("section", "chat-panel", element("h1", "", "Assistant"), messages, suggestions, form);
}
