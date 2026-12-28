/** The form for sending a notification with any values. */

import type { CustomNotification, NotificationValues } from "./admin-api";

const NAMES = ["subid", "order_id", "amount", "currency"] as const;

/** Reads the form exactly as typed: nothing is trimmed or checked. */
export function readForm(form: HTMLFormElement): CustomNotification {
  const read = (name: string) => (field(form, `${name}-left-out`).checked ? null : field(form, name).value);
  const values: CustomNotification = {
    subid: read("subid"),
    order_id: read("order_id"),
    amount: read("amount"),
    currency: read("currency"),
  };
  const signature = field(form, "signature").value;
  if (signature === "typed") values.sig = field(form, "sig").value;
  if (signature === "left-out") values.sig = null;
  return values; // for "correct" there is no `sig`, so StayFinder computes it
}

/** Copies the values of a sent notification, ready to change one and send it correctly signed. */
export function fillForm(form: HTMLFormElement, values: NotificationValues): void {
  for (const name of NAMES) {
    field(form, name).value = values[name] ?? "";
    field(form, `${name}-left-out`).checked = values[name] === null;
  }
  field(form, "signature").value = "correct";
  updateForm(form);
}

/** Turns off the boxes that won't be sent. */
export function updateForm(form: HTMLFormElement): void {
  for (const name of NAMES) {
    field(form, name).disabled = field(form, `${name}-left-out`).checked;
  }
  field(form, "sig").hidden = field(form, "signature").value !== "typed";
}

function field(form: HTMLFormElement, name: string): HTMLInputElement {
  // The signature choice is a <select>, but `value` works the same way.
  return form.elements.namedItem(name) as HTMLInputElement;
}
