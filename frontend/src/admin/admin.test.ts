/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import adminHtml from "../../public/admin.html?raw";
import { overview, sent } from "./admin-samples";

const OVERVIEW = "GET /api/admin/overview";
const LIST = "GET /api/test-tools/notifications";
const SEND = "POST /api/test-tools/notifications";
const RESEND = "POST /api/test-tools/notifications/1/resend";

let answers: Record<string, () => Response | Promise<Response>>;
const fetchMock = vi.fn(async (path: string, options: RequestInit) => {
  const answer = answers[`${options.method} ${path}`];
  if (!answer) throw new TypeError("Failed to fetch");
  return answer();
});

beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockClear();
  answers = {
    [OVERVIEW]: () => Response.json(overview),
    [LIST]: () => Response.json({ notifications: [sent] }),
    [SEND]: () => Response.json({ ...sent, id: 2, status_code: 403, response_body: "Wrong signature" }),
    [RESEND]: () => Response.json({ ...sent, id: 2, resend_of: 1 }),
  };
  // Only the body: the head would make the test environment load the CSS and script.
  document.body.innerHTML = adminHtml.slice(adminHtml.indexOf("<body"));
});
afterEach(() => vi.restoreAllMocks());

/** Runs admin.ts from the start and waits until its first load is done. */
async function openPage(): Promise<void> {
  vi.resetModules();
  await import("./admin");
  await idle();
}

const idle = () => vi.waitFor(() => expect(find<HTMLButtonElement>("#refresh").disabled).toBe(false));
const text = (selector: string) => find(selector).textContent;
const calls = () => fetchMock.mock.calls.map(([path, options]) => `${options.method} ${path}`);

function find<Found extends HTMLElement = HTMLElement>(selector: string): Found {
  const found = document.querySelector<Found>(selector);
  if (!found) throw new Error(`No ${selector}`);
  return found;
}

function input(name: string): HTMLInputElement {
  return find(`[name="${name}"]`);
}

function choose(name: string, change: { value?: string; checked?: boolean }): void {
  Object.assign(input(name), change);
  input(name).dispatchEvent(new Event("change", { bubbles: true }));
}

function clickRowButton(label: string): void {
  const buttons = [...document.querySelectorAll<HTMLButtonElement>("#notifications button")];
  buttons.find((button) => button.textContent === label)?.click();
}

/** Sends the form and returns the JSON that was sent. */
async function submit(): Promise<unknown> {
  find("#custom button").click();
  await idle();
  const call = fetchMock.mock.calls.find(([, options]) => options.method === "POST");
  return JSON.parse(String(call?.[1].body));
}

test("shows our data and the sent notifications", async () => {
  await openPage();
  expect(text("#performance")).toContain("66.7%");
  expect(text("#unlinked")).toBe("1");
  expect(text("#bookings")).toContain("order-1");
  expect(text("#clicks")).toContain("click-1");
  expect(text("#notifications")).toContain("Accepted (200)");
});

test("still shows our data when StayFinder can't be reached", async () => {
  answers[LIST] = () => Response.json({ detail: "StayFinder can't be reached" }, { status: 502 });
  await openPage();
  expect(find("#overview").hidden).toBe(false);
  expect(text("#bookings")).toContain("order-1");
  expect(find("#sent").hidden).toBe(true);
  expect(text("#notifications-problem")).toBe("StayFinder can't be reached.");
});

test("hides old data when it can't be loaded again, and recovers", async () => {
  await openPage();
  delete answers[OVERVIEW];
  find("#refresh").click();
  await idle();
  expect(find("#overview").hidden).toBe(true);
  expect(text("#overview-problem")).toBe("Our server can't be reached, or took too long to answer.");

  answers[OVERVIEW] = () => Response.json(overview);
  find("#refresh").click();
  await idle();
  expect(find("#overview").hidden).toBe(false);
  expect(find("#overview-problem").hidden).toBe(true);
});

test("re-sends once, says what happened and loads the data again", async () => {
  let answer = (_: Response) => {};
  answers[RESEND] = () => new Promise((resolve) => (answer = resolve));
  await openPage();
  fetchMock.mockClear();

  clickRowButton("Re-send");
  clickRowButton("Re-send");
  expect(text("#status")).toBe("Sending…");
  expect([...document.querySelectorAll("button")].every((button) => button.disabled)).toBe(true);

  answer(Response.json({ ...sent, id: 2, resend_of: 1 }));
  await idle();
  expect(text("#status")).toBe("Notification #2. Accepted (200)");
  expect(calls()).toEqual([RESEND, OVERVIEW, LIST]);
});

test("explains a failed send, and the buttons work again", async () => {
  answers[SEND] = () => Response.json({ detail: [] }, { status: 422 });
  await openPage();
  await submit();
  expect(text("#status")).toBe("StayFinder can't use these values.");
});

test("loads again when the user comes back to the tab", async () => {
  await openPage();
  fetchMock.mockClear();
  document.dispatchEvent(new Event("visibilitychange"));
  await idle();
  expect(calls()).toContain(OVERVIEW);
});

test("the form is ready to send an unlinked booking with a correct signature", async () => {
  await openPage();
  expect(await submit()).toEqual({
    subid: "unknown-click",
    order_id: "TEST-1",
    amount: "412.50",
    currency: "EUR",
  });
  expect(text("#status")).toBe("Notification #2. Refused (403): Wrong signature");
});

test("sends text as typed, and tells empty and left out apart", async () => {
  await openPage();
  choose("subid", { value: " <b>São Paulo</b> " });
  choose("amount", { value: "" });
  choose("currency-left-out", { checked: true });
  expect(input("currency").disabled).toBe(true);
  expect(await submit()).toEqual({
    subid: " <b>São Paulo</b> ",
    order_id: "TEST-1",
    amount: "",
    currency: null,
  });
});

test.each([
  ["typed", "wrong-signature"],
  ["left-out", null],
])("signature choice: %s", async (choice, sig) => {
  await openPage();
  expect(input("sig").hidden).toBe(true);
  choose("signature", { value: choice });
  expect(input("sig").hidden).toBe(choice !== "typed");
  expect(await submit()).toMatchObject({ sig });
});

test("copies a notification to the form, to send it with another amount", async () => {
  answers[LIST] = () => Response.json({ notifications: [{ ...sent, currency: null }] });
  await openPage();
  choose("signature", { value: "typed" });
  clickRowButton("Copy to form");
  choose("amount", { value: "500.00" });
  expect(await submit()).toEqual({
    subid: "click-1",
    order_id: "order-1",
    amount: "500.00",
    currency: null,
  });
});
