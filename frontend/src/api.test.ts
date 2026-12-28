import { expect, test, vi } from "vitest";
import { getSuggestions, sendMessage } from "./api";

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);

test("reads the suggestions", async () => {
  fetchMock.mockResolvedValue(Response.json({ sentences: ["red shoes"] }));
  expect(await getSuggestions()).toEqual(["red shoes"]);
  expect(fetchMock).toHaveBeenLastCalledWith("/api/chat/suggestions", expect.anything());
});

test("sends a message with the names the server expects", async () => {
  fetchMock.mockResolvedValue(Response.json({ reply: "Hello", offer: null }));
  expect(await sendMessage("user-1", "conversation-1", "hi")).toEqual({ reply: "Hello", offer: null });
  const [path, options] = fetchMock.mock.lastCall!;
  expect(path).toBe("/api/chat");
  expect(JSON.parse(String(options?.body))).toEqual({
    user_id: "user-1",
    conversation_id: "conversation-1",
    message: "hi",
  });
});
