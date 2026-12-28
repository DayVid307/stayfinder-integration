import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderWithTheme } from "../shared/test-render";
import type { Booking, Overview } from "./admin-api";
import { booking, click, overview } from "./admin-samples";
import { OurData } from "./our-data";

const HTML = "<img src=x onerror=alert(1)>";

const show = (changes: Partial<Overview> = {}) => renderWithTheme(<OurData overview={{ ...overview, ...changes }} />);
const section = (name: string) => screen.getByRole("region", { name });

/** The text of every cell, row by row, without the headings. */
function rows(name: string): (string | null)[][] {
  const [, ...bodyRows] = within(section(`${name} table`)).getAllByRole("row");
  return bodyRows.map((row) => Array.from(row.children, (cell) => cell.textContent));
}

function showBookings(...bookings: Booking[]) {
  show({ bookings: { ...overview.bookings, rows: bookings } });
  return rows("Bookings");
}

test("shows rates as percentages, and a dash when there is nothing to divide by", () => {
  show();
  expect(rows("Performance")).toEqual([
    ["Chat", "3", "2", "3", "66.7%", "50%"],
    ["Websites", "0", "0", "0", "–", "–"],
  ]);
  expect(section("Performance").textContent).toContain("Bookings not linked to a click: 1");
});

test("a booking row shows its click and the offer", () => {
  const [bookingCell, notes, clickCell, offerCell] = showBookings(booking)[0]!;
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

test("a click row shows its offer and how many bookings it led to", () => {
  show({ clicks: { total: 1, rows: [{ ...click, bookings: 2 }] } });
  const [clickCell, offerCell, bookings] = rows("Clicks")[0]!;
  expect(clickCell).toContain("click-1");
  expect(offerCell).toContain("User user-1");
  expect(bookings).toBe("2");
});

test("repeats, conflicts and unlinked bookings are labeled", () => {
  const conflict = { subid: "unknown", amount: "500.00", currency: "EUR", received_at: booking.received_at };
  const [, notes, clickCell, offerCell] = showBookings({
    ...booking,
    subid: "unknown",
    click: null,
    times_received: 3,
    last_conflict: conflict,
  })[0]!;
  expect(notes).toContain("Not linked");
  expect(notes).toContain("Received 3 times");
  expect(notes).toContain('Later received amount "500.00", kept "412.50"');
  expect(notes).not.toContain("currency"); // only the values that differ
  expect(clickCell).toBe('No click has the ID "unknown"');
  expect(offerCell).toBe("–");
});

test("shows the totals, and says when not every row is shown", () => {
  show({ bookings: { ...overview.bookings, total: 240, repeated: 7, conflicts: 2 } });
  expect(section("Bookings").textContent).toContain(
    "Total: 240. Received more than once: 7. With a conflict: 2. Showing the newest 1.",
  );
  expect(section("Clicks").textContent).toContain("Total: 1.");
  expect(section("Clicks").textContent).not.toContain("Showing the newest");
});

test("empty lists say so", () => {
  show({ clicks: { total: 0, rows: [] }, bookings: { total: 0, repeated: 0, conflicts: 0, rows: [] } });
  expect(rows("Bookings")).toEqual([["No bookings yet"]]);
  expect(rows("Clicks")).toEqual([["No clicks yet"]]);
});

test("every value is inserted as text, never as HTML", () => {
  const details = { [HTML]: HTML };
  const offer = { ...click.offer, shown_id: HTML, offer_id: HTML, vendor_domain: HTML, user_id: HTML, details };
  const badClick = { ...click, id: HTML, details, offer };
  const badBooking = {
    ...booking,
    partner: HTML,
    order_id: HTML,
    subid: HTML,
    amount: HTML,
    currency: HTML,
    last_conflict: { subid: `${HTML}2`, amount: `${HTML}2`, currency: `${HTML}2`, received_at: HTML },
  };
  const { container } = show({
    clicks: { total: 1, rows: [{ ...badClick, bookings: 1 }] },
    bookings: {
      ...overview.bookings,
      rows: [
        { ...badBooking, click: badClick },
        { ...badBooking, id: 2, click: null },
      ],
    },
  });
  const badRows = [...rows("Bookings"), ...rows("Clicks")];
  expect(badRows).toHaveLength(3);
  for (const row of badRows) expect(row.join()).toContain(HTML);
  expect(container.querySelector("img")).toBeNull();
});
