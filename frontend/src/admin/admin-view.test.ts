import { expect, test } from "vitest";
import { describeResult, notificationRows } from "./admin-notifications";
import { booking, click, overview, sent } from "./admin-samples";
import { bookingRows, bookingsSummary, clickRows, clicksSummary, performanceRows } from "./admin-view";

const HTML = "<img src=x onerror=alert(1)>";

function cellTexts(row: HTMLElement | undefined): (string | null)[] {
  return Array.from(row?.children ?? [], (cell) => cell.textContent);
}

test("shows rates as percentages, and a dash when there is nothing to divide by", () => {
  const [chat, site] = performanceRows(overview.performance);
  expect(cellTexts(chat)).toEqual(["Chat", "3", "2", "3", "66.7%", "50%"]);
  expect(cellTexts(site)).toEqual(["Websites", "0", "0", "0", "–", "–"]);
});

test("a booking row shows its click and the offer", () => {
  const [bookingCell, notes, clickCell, offerCell] = cellTexts(bookingRows([booking])[0]);
  expect(bookingCell).toContain("order-1");
  expect(bookingCell).toContain("412.50 EUR");
  expect(notes).toBe("Linked");
  expect(clickCell).toContain("click-1");
  expect(clickCell).toContain("dest: Rome adults: 2");
  expect(clickCell).toContain("2026-12-28 10:15:00 UTC");
  expect(offerCell).toContain("Website staybook.example");
  expect(offerCell).toContain("shown-1");
  expect(offerCell).toContain("User user-1");
});

test("repeats, conflicts and unlinked bookings are labeled", () => {
  const conflict = { subid: "unknown", amount: "500.00", currency: "EUR", received_at: booking.received_at };
  const unlinked = { ...booking, subid: "unknown", click: null, times_received: 3, last_conflict: conflict };
  const [, notes, clickCell] = cellTexts(bookingRows([unlinked])[0]);
  expect(notes).toContain("Not linked");
  expect(notes).toContain("Received 3 times");
  expect(notes).toContain('Later received amount "500.00", kept "412.50"');
  expect(notes).not.toContain("currency"); // only the values that differ
  expect(clickCell).toBe('No click has the ID "unknown"');
});

test("says when not every row is shown", () => {
  const bookings = { ...overview.bookings, total: 240, repeated: 7, conflicts: 2 };
  expect(bookingsSummary(bookings)).toBe(
    "Total: 240. Received more than once: 7. With a conflict: 2. Showing the newest 1.",
  );
  expect(clicksSummary(overview.clicks)).toBe("Total: 1.");
});

test("empty lists say so", () => {
  expect(cellTexts(bookingRows([])[0])).toEqual(["No bookings yet"]);
  expect(cellTexts(clickRows([])[0])).toEqual(["No clicks yet"]);
  expect(cellTexts(notificationRows([], () => {}, () => {})[0])).toEqual(["Nothing sent yet"]);
});

test.each([
  [{}, "Accepted (200)"],
  [{ status_code: 403, response_body: "Wrong signature" }, "Refused (403): Wrong signature"],
  [{ status_code: 500, response_body: "" }, "Refused (500): no reason given"],
  [{ status_code: null, error: "Could not connect" }, "No answer: Could not connect"],
  [{ status_code: null }, "No result yet"],
])("describes the result of a notification: %o", (changes, text) => {
  expect(describeResult({ ...sent, ...changes })).toBe(text);
});

test("a notification shows its origin, and left out and empty values", () => {
  const entry = { ...sent, id: 2, resend_of: 1, subid: null, amount: "" };
  const [attempt, , values] = cellTexts(notificationRows([entry], () => {}, () => {})[0]);
  expect(attempt).toContain("#2");
  expect(attempt).toContain("Re-send of #1");
  expect(values).toContain("subid: (left out)");
  expect(values).toContain("amount: (empty)");
});

test("every value is inserted as text, never as HTML", () => {
  const details = { [HTML]: HTML };
  const offer = { ...click.offer, shown_id: HTML, offer_id: HTML, vendor_domain: HTML, user_id: HTML, details };
  const badClick = { ...click, id: HTML, details, offer };
  const values = { subid: HTML, amount: HTML, currency: HTML };
  const badBooking = {
    ...booking,
    ...values,
    partner: HTML,
    order_id: HTML,
    last_conflict: { subid: `${HTML}2`, amount: `${HTML}2`, currency: `${HTML}2`, received_at: HTML },
  };
  const badSent = { ...sent, ...values, order_id: HTML, sig: HTML, created_at: HTML };

  const rows = [
    ...bookingRows([{ ...badBooking, click: badClick }, { ...badBooking, click: null }]),
    ...clickRows([{ ...badClick, bookings: 1 }]),
    ...notificationRows(
      [
        { ...badSent, status_code: 400, response_body: HTML },
        { ...badSent, status_code: null, error: HTML },
      ],
      () => {},
      () => {},
    ),
  ];
  expect(rows).toHaveLength(5);
  for (const row of rows) {
    expect(row.textContent).toContain(HTML);
    expect(row.querySelector("img")).toBeNull();
  }
});
