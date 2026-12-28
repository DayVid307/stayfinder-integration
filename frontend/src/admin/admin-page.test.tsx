import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { renderWithTheme } from "../shared/test-render";
import { AdminPage } from "./admin-page";
import { overview, sent } from "./admin-samples";

const OVERVIEW = "GET /api/admin/overview";
const LIST = "GET /api/test-tools/notifications";
const SEND = "POST /api/test-tools/notifications";
const RESEND = "POST /api/test-tools/notifications/1/resend";

// The network is the only thing replaced, so these tests cover the whole page.
let answers: Record<string, () => Response | Promise<Response>>;
const fetchMock = vi.fn(async (path: string, options: RequestInit) => {
  const answer = answers[`${options.method} ${path}`];
  if (!answer) throw new TypeError("Failed to fetch");
  return answer();
});

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  fetchMock.mockClear();
  answers = {
    [OVERVIEW]: () => Response.json(overview),
    [LIST]: () => Response.json({ notifications: [sent] }),
    [SEND]: () => Response.json({ ...sent, id: 2, status_code: 403, response_body: "Wrong signature" }),
    [RESEND]: () => Response.json({ ...sent, id: 2, resend_of: 1 }),
  };
});
afterEach(() => vi.restoreAllMocks());

/** Opens the page and waits until its first load is done. */
async function openPage() {
  const user = userEvent.setup();
  // StrictMode runs every effect twice, which must not load twice.
  renderWithTheme(
    <StrictMode>
      <AdminPage />
    </StrictMode>,
  );
  await idle();
  return {
    user,
    click: async (name: string) => {
      const role = name.startsWith("Leave out") ? "checkbox" : "button";
      await user.click(screen.getByRole(role, { name }));
      await idle();
    },
    type: async (label: string, text: string) => {
      await user.clear(input(label));
      await user.type(input(label), text);
    },
  };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const input = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const idle = () => waitFor(() => expect(button("Refresh").disabled).toBe(false));
const region = (name: string) => screen.queryByRole("region", { name });
const message = () => screen.getByRole("status").textContent;
const alerts = () => screen.queryAllByRole("alert").map((alert) => alert.textContent);
const calls = () => fetchMock.mock.calls.map(([path, options]) => `${options.method} ${path}`);

/** The JSON of the only notification that was sent. */
function sentJson(): unknown {
  const posts = fetchMock.mock.calls.filter(([, options]) => options.method === "POST");
  expect(posts).toHaveLength(1);
  return JSON.parse(String(posts[0]?.[1].body));
}

/** Makes an answer wait until the returned function is called. */
function hold(call: string): (response: Response) => void {
  let answer!: (response: Response) => void;
  const waiting = new Promise<Response>((resolve) => (answer = resolve));
  answers[call] = () => waiting;
  return (response) => answer(response);
}

function changeTab(hidden: boolean): void {
  vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
  fireEvent(document, new Event("visibilitychange"));
}

test("loads our data and the sent notifications once", async () => {
  await openPage();
  expect(region("Performance")?.textContent).toContain("66.7%");
  expect(region("Bookings")?.textContent).toContain("order-1");
  expect(region("Clicks")?.textContent).toContain("click-1");
  expect(region("Sent notifications table")?.textContent).toContain("Accepted (200)");
  expect(alerts()).toEqual([]);
  expect(calls()).toEqual([OVERVIEW, LIST]);
});

test("still shows our data when StayFinder can't be reached", async () => {
  answers[LIST] = () => Response.json({ detail: "StayFinder can't be reached" }, { status: 502 });
  await openPage();
  expect(region("Bookings")?.textContent).toContain("order-1");
  expect(region("Sent notifications table")).toBeNull();
  expect(alerts()).toEqual(["StayFinder can't be reached."]);
});

test("still shows StayFinder's notifications when our data can't be loaded", async () => {
  delete answers[OVERVIEW];
  await openPage();
  expect(region("Bookings")).toBeNull();
  expect(region("Sent notifications table")?.textContent).toContain("Accepted (200)");
  expect(alerts()).toEqual(["Our server can't be reached, or took too long to answer."]);
});

test("each part appears without waiting for the other", async () => {
  const answer = hold(LIST);
  renderWithTheme(<AdminPage />);
  expect((await screen.findByRole("region", { name: "Bookings" })).textContent).toContain("order-1");
  expect(screen.getByText("Loading…")).toBeTruthy();
  answer(Response.json({ notifications: [sent] }));
  await idle();
  expect(region("Sent notifications table")).not.toBeNull();
});

test("keeps old data while refreshing, hides it if that fails, and recovers", async () => {
  const { user, click } = await openPage();
  const answer = hold(OVERVIEW);
  await user.click(button("Refresh"));
  expect(region("Bookings")).not.toBeNull();
  answer(new Response("Internal Server Error", { status: 500 }));
  await idle();
  expect(region("Bookings")).toBeNull();
  expect(alerts()).toEqual(["Our server replied with an error (500)."]);

  answers[OVERVIEW] = () => Response.json(overview);
  await click("Refresh");
  expect(region("Bookings")).not.toBeNull();
  expect(alerts()).toEqual([]);
});

test("loads again when the user comes back to the tab, but not when they leave it", async () => {
  await openPage();
  fetchMock.mockClear();
  changeTab(true);
  expect(calls()).toEqual([]);
  changeTab(false);
  await idle();
  expect(calls()).toEqual([OVERVIEW, LIST]);
});

test("coming back during a load doesn't start a second one", async () => {
  const { user } = await openPage();
  const answer = hold(OVERVIEW);
  fetchMock.mockClear();
  await user.click(button("Refresh"));
  changeTab(false);
  answer(Response.json(overview));
  await idle();
  expect(calls()).toEqual([OVERVIEW, LIST]);
});

test("re-sends once, says what happened and loads the data again", async () => {
  const { user } = await openPage();
  const answer = hold(RESEND);
  fetchMock.mockClear();

  await user.dblClick(button("Re-send #1"));
  expect(message()).toBe("Sending…");
  expect(screen.getAllByRole<HTMLButtonElement>("button").every((each) => each.disabled)).toBe(true);

  answer(Response.json({ ...sent, id: 2, resend_of: 1 }));
  await idle();
  expect(message()).toBe("Notification #2. Accepted (200)");
  expect(calls()).toEqual([RESEND, OVERVIEW, LIST]);
});

test("explains a failed send, and the buttons work again", async () => {
  answers[SEND] = () => Response.json({ detail: [] }, { status: 422 });
  const { click } = await openPage();
  await click("Send");
  expect(message()).toBe("StayFinder can't use these values.");
  expect(button("Send").disabled).toBe(false);
});

test("the form is ready to send an unlinked booking with a correct signature", async () => {
  const { click } = await openPage();
  await click("Send");
  expect(sentJson()).toEqual({
    subid: "unknown-click",
    order_id: "TEST-1",
    amount: "412.50",
    currency: "EUR",
  });
  expect(message()).toBe("Notification #2. Refused (403): Wrong signature");
});

test("sends text as typed, and tells empty and left out apart", async () => {
  const { user, click, type } = await openPage();
  await type("subid", " <b>São Paulo</b> ");
  await user.clear(input("amount"));
  await click("Leave out currency");
  expect(input("currency").disabled).toBe(true);
  await click("Send");
  expect(sentJson()).toEqual({
    subid: " <b>São Paulo</b> ",
    order_id: "TEST-1",
    amount: "",
    currency: null,
  });
});

test.each(["412.5", "0412.50", "1e3", " 7 "])("never reformats the amount %j", async (amount) => {
  const { click, type } = await openPage();
  await type("amount", amount);
  await click("Send");
  expect(sentJson()).toMatchObject({ amount });
});

test('unticking "Leave out" brings the text back', async () => {
  const { click } = await openPage();
  await click("Leave out amount");
  await click("Leave out amount");
  expect(input("amount").disabled).toBe(false);
  await click("Send");
  expect(sentJson()).toMatchObject({ amount: "412.50" });
});

test.each([
  ["Typed by hand", "wrong-signature"],
  ["Left out", null],
])("signature choice: %s", async (choice, sig) => {
  const { user, click } = await openPage();
  expect(screen.queryByLabelText("Signature to send")).toBeNull();
  await user.selectOptions(screen.getByLabelText("Signature"), choice);
  expect(screen.queryByLabelText("Signature to send") !== null).toBe(sig !== null);
  await click("Send");
  expect(sentJson()).toMatchObject({ sig });
});

test("copies a notification to the form, ready to type another amount", async () => {
  answers[LIST] = () => Response.json({ notifications: [{ ...sent, currency: null }] });
  const { user, click } = await openPage();
  await user.selectOptions(screen.getByLabelText("Signature"), "Typed by hand");
  await click("Leave out amount"); // the box must be usable again before it gets focus
  await click("Copy to form #1");
  expect(message()).toBe("Copied #1. Change a value and send it.");
  expect(document.activeElement).toBe(input("amount"));

  await user.keyboard("500.00"); // replaces the selected amount
  await click("Send");
  expect(sentJson()).toEqual({
    subid: "click-1",
    order_id: "order-1",
    amount: "500.00",
    currency: null,
  });
});
