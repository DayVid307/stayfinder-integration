/** Turns our own data into table rows. element() inserts every value as text, never as HTML. */

import type { Booking, Click, Details, Offer, Overview, Performance } from "./admin-api";
import { element } from "../shared/dom";

export function performanceRows({ chat, site }: Overview["performance"]): HTMLElement[] {
  return [performanceRow("Chat", chat), performanceRow("Websites", site)];
}

function performanceRow(name: string, numbers: Performance): HTMLElement {
  return row(
    name,
    String(numbers.shown),
    String(numbers.clicked),
    String(numbers.bookings),
    formatRate(numbers.click_rate),
    formatRate(numbers.booking_rate),
  );
}

function formatRate(rate: number | null): string {
  if (rate === null) return "–";
  return rate.toLocaleString("en", { style: "percent", maximumFractionDigits: 1 });
}

export function bookingsSummary({ total, repeated, conflicts, rows }: Overview["bookings"]): string {
  const counts = `Total: ${total}. Received more than once: ${repeated}. With a conflict: ${conflicts}.`;
  return counts + newestOnly(rows.length, total);
}

export function clicksSummary({ total, rows }: Overview["clicks"]): string {
  return `Total: ${total}.${newestOnly(rows.length, total)}`;
}

function newestOnly(shown: number, total: number): string {
  return shown < total ? ` Showing the newest ${shown}.` : "";
}

export function bookingRows(bookings: Booking[]): HTMLElement[] {
  if (bookings.length === 0) return [row("No bookings yet")];
  return bookings.map((booking) =>
    row(
      cell(
        element("strong", "", booking.order_id),
        line(`${booking.amount} ${booking.currency}`),
        muted(`${booking.partner}, ${formatTime(booking.received_at)}`),
      ),
      cell(...bookingNotes(booking)),
      booking.click ? clickCell(booking.click) : cell(`No click has the ID "${booking.subid}"`),
      booking.click ? offerCell(booking.click.offer) : "–",
    ),
  );
}

function bookingNotes(booking: Booking): HTMLElement[] {
  const notes = [booking.click ? tag("good", "Linked") : tag("warn", "Not linked")];
  if (booking.times_received > 1) {
    notes.push(tag("warn", `Received ${booking.times_received} times`));
  }
  const conflict = booking.last_conflict;
  if (conflict) {
    const names = ["subid", "amount", "currency"] as const;
    const different = names.filter((name) => conflict[name] !== booking[name]);
    notes.push(
      tag("bad", "Conflict"),
      ...different.map((name) => line(`Later received ${name} "${conflict[name]}", kept "${booking[name]}"`)),
      muted(formatTime(conflict.received_at)),
    );
  }
  return notes;
}

export function clickRows(clicks: Overview["clicks"]["rows"]): HTMLElement[] {
  if (clicks.length === 0) return [row("No clicks yet")];
  return clicks.map((click) => row(clickCell(click), offerCell(click.offer), String(click.bookings)));
}

function clickCell(click: Click): HTMLElement {
  return cell(element("code", "", click.id), details(click.details), muted(formatTime(click.created_at)));
}

function offerCell(offer: Offer): HTMLElement {
  const place = offer.surface === "chat" ? "Chat" : `Website ${offer.vendor_domain}`;
  return cell(
    line(`${place}, ${offer.offer_id}`),
    element("code", "", offer.shown_id),
    line(`User ${offer.user_id}`),
    details(offer.details),
    muted(formatTime(offer.created_at)),
  );
}

function details(values: Details): HTMLElement {
  const pairs = Object.entries(values).map(([name, value]) => element("span", "pair", `${name}: ${value}`));
  if (pairs.length === 0) return line("No details");
  return element("span", "", ...pairs.flatMap((pair) => [pair, " "])); // the space matters when copying
}

// Small pieces, also used by admin-notifications.ts.

export function row(...cells: (HTMLElement | string)[]): HTMLElement {
  return element("tr", "", ...cells.map((content) => element("td", "", content)));
}

/** Puts each item on its own line inside one table cell. */
export function cell(...items: (Node | string)[]): HTMLElement {
  return element("div", "", ...items.map((item) => element("div", "", item)));
}

export function line(text: string): HTMLElement {
  return element("span", "", text);
}

export function muted(text: string): HTMLElement {
  return element("span", "muted", text);
}

export function tag(kind: "good" | "warn" | "bad", text: string): HTMLElement {
  return element("span", `tag ${kind}`, text);
}

/** "2026-12-28T10:15:00.000000Z" becomes "2026-12-28 10:15:00 UTC". */
export function formatTime(timestamp: string): string {
  return `${timestamp.slice(0, 19).replace("T", " ")} UTC`;
}
