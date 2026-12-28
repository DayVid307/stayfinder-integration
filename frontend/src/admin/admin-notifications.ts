/** The list of notifications that StayFinder sent. */

import type { SentNotification } from "./admin-api";
import { cell, formatTime, line, muted, row, tag } from "./admin-view";
import { element } from "../shared/dom";

type OnClick = (entry: SentNotification) => void;

export function notificationRows(
  entries: SentNotification[],
  onResend: OnClick,
  onCopy: OnClick,
): HTMLElement[] {
  if (entries.length === 0) return [row("Nothing sent yet")];
  return entries.map((entry) => {
    const attempt = [element("strong", "", `#${entry.id}`), muted(formatTime(entry.created_at))];
    if (entry.resend_of !== null) attempt.push(line(`Re-send of #${entry.resend_of}`));
    const names = ["subid", "order_id", "amount", "currency", "sig"] as const;
    return row(
      cell(...attempt),
      cell(tag(resultKind(entry), describeResult(entry))),
      cell(...names.map((name) => line(`${name}: ${describeValue(entry[name])}`))),
      cell(button("Re-send", () => onResend(entry)), button("Copy to form", () => onCopy(entry))),
    );
  });
}

export function describeResult({ status_code, response_body, error }: SentNotification): string {
  if (error !== null) return `No answer: ${error}`;
  if (status_code === null) return "No result yet";
  if (status_code === 200) return "Accepted (200)";
  return `Refused (${status_code}): ${response_body || "no reason given"}`;
}

function resultKind({ status_code, error }: SentNotification): "good" | "warn" | "bad" {
  if (status_code === null && error === null) return "warn"; // no result yet
  return status_code === 200 ? "good" : "bad";
}

function describeValue(value: string | null): string {
  if (value === null) return "(left out)";
  return value === "" ? "(empty)" : value;
}

function button(text: string, onClick: () => void): HTMLElement {
  const created = element("button", "", text);
  created.type = "button";
  created.addEventListener("click", onClick);
  return created;
}
