/** Example data for the admin tests. */

import type { Booking, Click, Overview, SentNotification } from "./admin-api";

export const click: Click = {
  id: "click-1",
  created_at: "2026-12-28T10:15:00.000000Z",
  details: { dest: "Rome", adults: "2" },
  offer: {
    shown_id: "shown-1",
    offer_id: "stayfinder-hotels",
    partner: "stayfinder",
    surface: "site",
    vendor_domain: "staybook.example",
    user_id: "user-1",
    details: { dest: "Rome" },
    created_at: "2026-12-28T10:14:00.000000Z",
  },
};

export const booking: Booking = {
  id: 1,
  partner: "stayfinder",
  order_id: "order-1",
  subid: "click-1",
  amount: "412.50",
  currency: "EUR",
  received_at: "2026-12-28T10:16:00.000000Z",
  times_received: 1,
  last_conflict: null,
  click,
};

export const overview: Overview = {
  performance: {
    chat: { shown: 3, clicked: 2, bookings: 3, click_rate: 2 / 3, booking_rate: 0.5 },
    site: { shown: 0, clicked: 0, bookings: 0, click_rate: null, booking_rate: null },
    unlinked_bookings: 1,
  },
  clicks: { total: 1, rows: [{ ...click, bookings: 1 }] },
  bookings: { total: 1, repeated: 0, conflicts: 0, rows: [booking] },
};

export const sent: SentNotification = {
  id: 1,
  resend_of: null,
  subid: "click-1",
  order_id: "order-1",
  amount: "412.50",
  currency: "EUR",
  sig: "abc123",
  created_at: "2026-12-28T10:16:00.000000Z",
  status_code: 200,
  response_body: "OK",
  error: null,
};
