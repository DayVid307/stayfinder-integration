import { beforeEach, expect, test, vi } from "vitest";
import { type Card, type ChatReply, getSuggestions, sendMessage } from "../shared/api";
import { createChatPanel } from "./chat-panel";

vi.mock("../shared/api");
const FAILED = "Couldn't reach the server. Please try again.";
const OFFER: Card = {
  shown_id: "shown-1",
  offer_id: "shoes",
  title: "Shoes from Acme",
  button: "See shoes",
  details: [{ name: "brand", label: "Brand", type: "text", required: true, value: "Acme" }],
};

beforeEach(() => {
  vi.resetAllMocks();
  document.body.replaceChildren();
  vi.mocked(getSuggestions).mockResolvedValue(["red shoes", "blue shoes"]);
  vi.mocked(sendMessage).mockResolvedValue({ reply: "Hello", offer: null });
});

/** Adds the panel to the page and waits for its suggestions. */
async function openPanel() {
  const panel = createChatPanel("user-1", "conversation-1");
  document.body.append(panel);
  await settle();
  const input = panel.querySelector<HTMLInputElement>(".message-form input")!;
  const form = panel.querySelector("form")!;
  return {
    panel,
    input,
    sendButton: form.querySelector("button")!,
    suggestions: [...panel.querySelectorAll<HTMLButtonElement>(".suggestions button")],
    messages: () => [...panel.querySelectorAll(".message")].map((message) => message.textContent),
    submit(text: string) {
      input.value = text;
      form.dispatchEvent(new Event("submit", { cancelable: true }));
    },
  };
}

/** Lets finished promises run their follow-up code. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

test("sends the trimmed message with both IDs and shows the reply", async () => {
  const { input, messages, submit, panel } = await openPanel();
  submit("  hi there ");
  expect(input.value).toBe("");
  await settle();
  expect(sendMessage).toHaveBeenCalledWith("user-1", "conversation-1", "hi there");
  expect(messages()).toEqual(["hi there", "Hello"]);
  expect(panel.querySelector(".offer-card")).toBeNull();
});

test("shows the offer card after the reply", async () => {
  vi.mocked(sendMessage).mockResolvedValue({ reply: "An offer", offer: OFFER });
  const { panel, submit } = await openPanel();
  submit("red shoes");
  await settle();
  expect(panel.querySelector(".message:last-child .offer-card h2")?.textContent).toBe("Shoes from Acme");
});

test("a suggestion is sent at once and leaves typed text alone", async () => {
  const { input, suggestions, messages } = await openPanel();
  expect(suggestions.map((button) => button.textContent)).toEqual(["red shoes", "blue shoes"]);
  input.value = "a draft";
  suggestions[1]!.click();
  await settle();
  expect(messages()).toEqual(["blue shoes", "Hello"]);
  expect(input.value).toBe("a draft");
  expect(document.activeElement).toBe(input);
});

test("sends one message at a time", async () => {
  let answer!: (reply: ChatReply) => void;
  vi.mocked(sendMessage).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { input, messages, sendButton, submit, suggestions } = await openPanel();
  const buttons = [sendButton, ...suggestions];

  submit("first");
  submit("second");
  suggestions[0]!.click();
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(messages()).toEqual(["first", "Thinking..."]);
  expect(buttons.every((button) => button.disabled)).toBe(true);
  expect(input.value).toBe("second"); // not lost

  answer({ reply: "Hello", offer: null });
  await settle();
  expect(messages()).toEqual(["first", "Hello"]);
  expect(buttons.some((button) => button.disabled)).toBe(false);
});

test("a failed send is shown, and the text comes back to try again", async () => {
  vi.mocked(sendMessage).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const { input, messages, sendButton, submit } = await openPanel();
  submit("hi");
  await settle();
  expect(messages()).toEqual(["hi", FAILED]);
  expect(input.value).toBe("hi");
  expect(sendButton.disabled).toBe(false);

  submit(input.value);
  await settle();
  expect(messages()).toEqual(["hi", FAILED, "hi", "Hello"]);
});

test("a failed send doesn't replace newly typed text", async () => {
  vi.mocked(sendMessage).mockRejectedValue(new Error());
  const { input, submit } = await openPanel();
  submit("hi");
  input.value = "something new";
  await settle();
  expect(input.value).toBe("something new");
});

test("an unusable reply also ends the waiting", async () => {
  vi.mocked(sendMessage).mockResolvedValue({ reply: "Hello", offer: {} as Card });
  const { messages, sendButton, submit } = await openPanel();
  submit("hi");
  await settle();
  expect(messages()).not.toContain("Thinking...");
  expect(messages()).toContain(FAILED);
  expect(sendButton.disabled).toBe(false);
});

test("ignores an empty message and limits the length", async () => {
  const { input, messages, submit } = await openPanel();
  submit("   ");
  expect(sendMessage).not.toHaveBeenCalled();
  expect(messages()).toEqual([]);
  expect(input.maxLength).toBe(2000);
});

test("still works when the suggestions can't be loaded", async () => {
  vi.mocked(getSuggestions).mockRejectedValue(new Error());
  const { panel, messages, submit } = await openPanel();
  expect(panel.querySelector(".suggestions")?.textContent).toContain("Couldn't load the examples");
  submit("hi");
  await settle();
  expect(messages()).toEqual(["hi", "Hello"]);
});

test("shows no suggestion heading when there are none", async () => {
  vi.mocked(getSuggestions).mockResolvedValue([]);
  const { panel } = await openPanel();
  expect(panel.querySelector(".suggestions")?.textContent).toBe("");
});

test("user and server text is never inserted as HTML", async () => {
  const html = "<img src=x onerror=alert(1)>";
  vi.mocked(getSuggestions).mockResolvedValue([html]);
  vi.mocked(sendMessage).mockResolvedValue({ reply: html, offer: null });
  const { panel, messages, submit, suggestions } = await openPanel();
  submit(html);
  await settle();
  expect(messages()).toEqual([html, html]);
  expect(suggestions[0]!.textContent).toBe(html);
  expect(panel.querySelector("img")).toBeNull();
});
