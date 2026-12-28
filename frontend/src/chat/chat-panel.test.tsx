import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { type Card, type ChatReply, getSuggestions, sendMessage } from "../shared/api";
import { renderWithTheme } from "../shared/test-render";
import { ChatPanel } from "./chat-panel";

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
  vi.mocked(getSuggestions).mockResolvedValue(["red shoes", "blue shoes"]);
  vi.mocked(sendMessage).mockResolvedValue({ reply: "Hello", offer: null });
});

/** Shows the panel and waits for its suggestions. */
async function openPanel() {
  const user = userEvent.setup();
  const { container } = renderWithTheme(<ChatPanel userId="user-1" visible />);
  await waitFor(() => expect(getSuggestions).toHaveBeenCalled());
  await screen.findByLabelText("Message");
  const input = screen.getByLabelText<HTMLInputElement>("Message");
  return {
    user,
    container,
    input,
    messages: () => [...container.querySelectorAll(".bubble")].map((bubble) => bubble.textContent),
    submit: (text: string) => user.type(input, `${text}{Enter}`),
  };
}

const button = (name: string) => screen.findByRole<HTMLButtonElement>("button", { name });

/** Makes the next reply wait until the returned function is called. */
function holdReply(): (reply: ChatReply) => void {
  let answer!: (reply: ChatReply) => void;
  vi.mocked(sendMessage).mockReturnValue(new Promise((resolve) => (answer = resolve)));
  return (reply) => answer(reply);
}

test("sends the trimmed message with both IDs and shows the reply", async () => {
  const { input, messages, submit } = await openPanel();
  await submit("  hi there ");
  expect(input.value).toBe("");
  await waitFor(() => expect(messages()).toEqual(["hi there", "Hello"]));
  expect(sendMessage).toHaveBeenCalledWith("user-1", expect.stringMatching(/^[0-9a-f]{32}$/), "hi there");
  expect(screen.queryByRole("link")).toBeNull();
});

test("every message belongs to the same conversation", async () => {
  const { messages, submit } = await openPanel();
  await submit("one");
  await waitFor(() => expect(messages()).toHaveLength(2));
  await submit("two");
  const [first, second] = vi.mocked(sendMessage).mock.calls;
  expect(second?.[1]).toBe(first?.[1]);
});

test("shows the offer card directly, after the reply", async () => {
  vi.mocked(sendMessage).mockResolvedValue({ reply: "An offer", offer: OFFER });
  const { container, submit } = await openPanel();
  await submit("red shoes");
  await screen.findByRole("heading", { name: "Shoes from Acme" });
  expect(container.querySelector(".message:last-child .bubble + .offer-card")).not.toBeNull();
});

test("a suggestion is sent at once and leaves typed text alone", async () => {
  const { user, input, messages } = await openPanel();
  await user.type(input, "a draft");
  await user.click(await button("blue shoes"));
  await waitFor(() => expect(messages()).toEqual(["blue shoes", "Hello"]));
  expect(input.value).toBe("a draft");
  expect(document.activeElement).toBe(input);
});

test("sends one message at a time", async () => {
  const answer = holdReply();
  const { input, messages, submit } = await openPanel();
  const buttons = await Promise.all(["Send", "red shoes", "blue shoes"].map(button));

  await submit("first");
  await submit("second");
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(messages()).toEqual(["first", "Thinking..."]);
  expect(buttons.every((each) => each.disabled)).toBe(true);
  expect(input.value).toBe("second"); // not lost

  answer({ reply: "Hello", offer: null });
  await waitFor(() => expect(messages()).toEqual(["first", "Hello"]));
  expect(buttons.some((each) => each.disabled)).toBe(false);
});

test("a failed send is shown, and the text comes back to try again", async () => {
  vi.mocked(sendMessage).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const { user, input, messages, submit } = await openPanel();
  await submit("hi");
  await waitFor(() => expect(messages()).toEqual(["hi", FAILED]));
  expect(input.value).toBe("hi");

  await user.click(await button("Send"));
  await waitFor(() => expect(messages()).toEqual(["hi", FAILED, "hi", "Hello"]));
});

test("a failed send doesn't replace newly typed text", async () => {
  let fail!: (error: Error) => void;
  vi.mocked(sendMessage).mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
  const { user, input, messages, submit } = await openPanel();
  await submit("hi");
  await user.type(input, "something new");
  fail(new Error());
  await waitFor(() => expect(messages()).toContain(FAILED));
  expect(input.value).toBe("something new");
});

test("an unusable reply also ends the waiting", async () => {
  vi.mocked(sendMessage).mockResolvedValue(null as unknown as ChatReply);
  const { messages, submit } = await openPanel();
  await submit("hi");
  await waitFor(() => expect(messages()).toEqual(["hi", FAILED]));
  expect((await button("Send")).disabled).toBe(false);
});

test("ignores an empty message and limits the length", async () => {
  const { input, messages, submit } = await openPanel();
  await submit("   ");
  expect(sendMessage).not.toHaveBeenCalled();
  expect(messages()).toEqual([]);
  expect(input.maxLength).toBe(2000);
});

test("still works when the suggestions can't be loaded", async () => {
  vi.mocked(getSuggestions).mockRejectedValue(new Error());
  const { messages, submit } = await openPanel();
  await screen.findByText(/Couldn't load the examples/);
  await submit("hi");
  await waitFor(() => expect(messages()).toEqual(["hi", "Hello"]));
});

test("shows no suggestion heading when there are none", async () => {
  vi.mocked(getSuggestions).mockResolvedValue([]);
  await openPanel();
  expect(screen.queryByText("Try one of these:")).toBeNull();
});

test("user and server text is never inserted as HTML", async () => {
  const html = "<img src=x onerror=alert(1)>";
  vi.mocked(getSuggestions).mockResolvedValue([html]);
  vi.mocked(sendMessage).mockResolvedValue({ reply: html, offer: null });
  const { container, messages, submit } = await openPanel();
  await button(html);
  await submit(html);
  await waitFor(() => expect(messages()).toEqual([html, html]));
  expect(container.querySelector("img")).toBeNull();
});
