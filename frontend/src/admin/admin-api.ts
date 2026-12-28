/** What the admin page receives and sends. The formats are described in docs/architecture.md. */

import { HttpError, requestJson } from "../shared/http";

export type Details = Record<string, string>;

export interface Performance {
  shown: number;
  clicked: number;
  bookings: number;
  click_rate: number | null;
  booking_rate: number | null;
}

export interface Offer {
  shown_id: string;
  offer_id: string;
  partner: string;
  surface: "chat" | "site";
  vendor_domain: string | null;
  user_id: string;
  details: Details;
  created_at: string;
}

export interface Click {
  id: string;
  created_at: string;
  details: Details;
  offer: Offer;
}

export interface Booking {
  id: number;
  partner: string;
  order_id: string;
  subid: string;
  amount: string;
  currency: string;
  received_at: string;
  times_received: number;
  last_conflict: { subid: string; amount: string; currency: string; received_at: string } | null;
  click: Click | null;
}

export interface Overview {
  performance: { chat: Performance; site: Performance; unlinked_bookings: number };
  clicks: { total: number; rows: (Click & { bookings: number })[] };
  bookings: { total: number; repeated: number; conflicts: number; rows: Booking[] };
}

/** null leaves the parameter out of the notification. "" sends it empty. */
export interface NotificationValues {
  subid: string | null;
  order_id: string | null;
  amount: string | null;
  currency: string | null;
}

/** Without `sig`, StayFinder computes the correct signature. */
export type CustomNotification = NotificationValues & { sig?: string | null };

/** One attempt to send a notification. */
export interface SentNotification extends NotificationValues {
  id: number;
  resend_of: number | null;
  sig: string | null;
  created_at: string;
  status_code: number | null;
  response_body: string | null;
  error: string | null;
}

const NOTIFICATIONS = "/api/test-tools/notifications";

export function getOverview(): Promise<Overview> {
  return requestJson("/api/admin/overview");
}

export async function getNotifications(): Promise<SentNotification[]> {
  const reply = await requestJson<{ notifications: SentNotification[] }>(NOTIFICATIONS);
  return reply.notifications;
}

export function sendCustom(values: CustomNotification): Promise<SentNotification> {
  return requestJson(NOTIFICATIONS, values);
}

export function resend(id: number): Promise<SentNotification> {
  return requestJson(`${NOTIFICATIONS}/${id}/resend`, undefined, "POST");
}

/** A sentence for the user about a failed request. */
export function describeProblem(error: unknown): string {
  if (!(error instanceof HttpError)) return "Our server can't be reached, or took too long to answer.";
  if (error.status === 422) return "StayFinder can't use these values.";
  return `${error.detail ?? `Our server replied with an error (${error.status})`}.`;
}
