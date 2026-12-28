import { afterEach, expect, test, vi } from "vitest";
import { requestJson } from "./http";

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => {
  fetchMock.mockReset();
  vi.restoreAllMocks();
});

test("sends a GET without a body", async () => {
  fetchMock.mockResolvedValue(Response.json({ sentences: [] }));
  expect(await requestJson("/api/things")).toEqual({ sentences: [] });
  expect(fetchMock).toHaveBeenCalledWith("/api/things", {
    method: "GET",
    signal: expect.any(AbortSignal),
  });
});

test("sends a POST with a JSON body", async () => {
  fetchMock.mockResolvedValue(Response.json({}));
  await requestJson("/api/things", { city: "São Paulo" });
  expect(fetchMock).toHaveBeenCalledWith("/api/things", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"city":"São Paulo"}',
    signal: expect.any(AbortSignal),
  });
});

test("sends a POST without a body when asked", async () => {
  fetchMock.mockResolvedValue(Response.json({}));
  await requestJson("/api/things/1/resend", undefined, "POST");
  expect(fetchMock).toHaveBeenCalledWith("/api/things/1/resend", {
    method: "POST",
    signal: expect.any(AbortSignal),
  });
});

test.each([
  ["a text detail", Response.json({ detail: "Not known" }, { status: 404 }), 404, "Not known"],
  ["a list of problems", Response.json({ detail: [{ msg: "Too long" }] }, { status: 422 }), 422, null],
  ["no JSON", new Response("Internal Server Error", { status: 500 }), 500, null],
  ["JSON null", new Response("null", { status: 502 }), 502, null],
])("throws the status and reason: %s", async (_case, response, status, detail) => {
  fetchMock.mockResolvedValue(response);
  await expect(requestJson("/api/things")).rejects.toMatchObject({ status, detail });
});

test("passes on a connection failure", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  await expect(requestJson("/api/things")).rejects.toThrow("Failed to fetch");
});

test("gives up after 10 seconds", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout");
  fetchMock.mockResolvedValue(Response.json({}));
  await requestJson("/api/things");
  expect(timeout).toHaveBeenCalledWith(10_000);
});
