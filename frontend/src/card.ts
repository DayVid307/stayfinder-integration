import type { Card, CardDetail } from "./api";
import { element } from "./dom";

/** An offer with one input per detail, and a link that works once the details are filled. */
export function createOfferCard(card: Card): HTMLElement {
  const inputs = card.details.map(createInput);
  const fields = card.details.map((detail, index) =>
    element("label", "offer-field", detail.required ? `${detail.label} (required)` : detail.label, inputs[index]!),
  );
  const link = element("a", "offer-button", card.button);
  link.target = "_blank";
  link.rel = "noopener";
  link.role = "link"; // without an address, a screen reader wouldn't call it a link
  const hint = element("p", "offer-hint", "Some details are missing or not valid.");

  function updateLink(): void {
    const ready = inputs.every(isFilledCorrectly);
    if (ready) {
      link.href = clickAddress(card.shown_id, inputs);
    } else {
      link.removeAttribute("href"); // a link without an address can't be clicked
    }
    link.ariaDisabled = String(!ready);
    hint.hidden = ready;
  }

  const section = element("section", "offer-card", element("h2", "", card.title), ...fields, link, hint);
  section.ariaLabel = card.title;
  section.addEventListener("input", updateLink);
  updateLink();
  return section;
}

function createInput(detail: CardDetail): HTMLInputElement {
  const input = element("input");
  input.type = detail.type;
  input.name = detail.name;
  input.required = detail.required;
  input.value = detail.value ?? "";
  return input;
}

/**
 * Checks only what the browser knows from the input's type. The partner's own rules, such as
 * how two dates relate, are checked by the server when the link is opened.
 */
function isFilledCorrectly(input: HTMLInputElement): boolean {
  const onlySpaces = input.required && input.value.trim() === "";
  return !onlySpaces && input.checkValidity();
}

function clickAddress(shownId: string, inputs: HTMLInputElement[]): string {
  const query = new URLSearchParams();
  for (const input of inputs) {
    const value = input.value.trim();
    if (value) query.set(input.name, value);
  }
  return `/go/${encodeURIComponent(shownId)}?${query}`;
}
