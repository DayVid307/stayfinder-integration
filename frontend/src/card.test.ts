import { expect, test } from "vitest";
import type { Card, CardDetail } from "./api";
import { createOfferCard } from "./card";

// An invented offer, to show that the card isn't written for one partner.
const BRAND: CardDetail = { name: "brand", label: "Brand", type: "text", required: true, value: "Acme" };
const SIZE: CardDetail = { name: "size", label: "Size", type: "number", required: true, value: "42" };
const NEEDED_BY: CardDetail = { name: "by", label: "Needed by", type: "date", required: true, value: "2027-01-08" };

function show(details: CardDetail[], changes: Partial<Card> = {}) {
  const card = createOfferCard({
    shown_id: "shown-1",
    offer_id: "shoes",
    title: "Shoes from Acme",
    button: "See shoes",
    details,
    ...changes,
  });
  const link = card.querySelector("a")!;
  return {
    card,
    link,
    hint: card.querySelector<HTMLElement>(".offer-hint")!,
    address: () => link.getAttribute("href"),
    type(name: string, value: string) {
      const input = card.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
  };
}

test("a complete card links to the click address in a new tab, with every detail", () => {
  const { card, link, hint, address } = show([BRAND, SIZE, NEEDED_BY]);
  expect(card.querySelector("h2")?.textContent).toBe("Shoes from Acme");
  expect(link.textContent).toBe("See shoes");
  expect(address()).toBe("/go/shown-1?brand=Acme&size=42&by=2027-01-08");
  expect(link.target).toBe("_blank");
  expect(link.rel).toBe("noopener");
  expect(link.ariaDisabled).toBe("false");
  expect(hint.hidden).toBe(true);
});

test("each detail has a labelled input of its own type, filled when the value is known", () => {
  const { card } = show([BRAND, { ...SIZE, value: null }, { ...NEEDED_BY, required: false }]);
  const fields = [...card.querySelectorAll("label")].map((label) => {
    const input = label.querySelector("input")!;
    return [label.textContent, input.type, input.value];
  });
  expect(fields).toEqual([
    ["Brand (required)", "text", "Acme"],
    ["Size (required)", "number", ""],
    ["Needed by", "date", "2027-01-08"],
  ]);
});

test("the link works only after the last missing detail is filled", () => {
  const { link, hint, address, type } = show([BRAND, { ...SIZE, value: null }, { ...NEEDED_BY, value: null }]);
  expect(address()).toBeNull();
  expect(link.ariaDisabled).toBe("true");
  expect(hint.hidden).toBe(false);

  type("size", "42");
  expect(address()).toBeNull();
  type("by", "2027-01-08");
  expect(address()).toBe("/go/shown-1?brand=Acme&size=42&by=2027-01-08");
  expect(hint.hidden).toBe(true);
});

test("editing a filled detail updates the link, and clearing it disables the link", () => {
  const { address, type } = show([BRAND]);
  type("brand", "Other");
  expect(address()).toBe("/go/shown-1?brand=Other");
  type("brand", "");
  expect(address()).toBeNull();
});

test.each([
  ["brand", "   "],
  ["size", "2.5"],
  ["size", "many"],
  ["by", "soon"],
])("%s doesn't accept %j", (name, value) => {
  const { address, type } = show([BRAND, SIZE, NEEDED_BY]);
  type(name, value);
  expect(address()).toBeNull();
});

test("an empty optional detail is left out", () => {
  const { address } = show([BRAND, { ...SIZE, required: false, value: null }]);
  expect(address()).toBe("/go/shown-1?brand=Acme");
});

test("special characters are encoded, and surrounding spaces removed", () => {
  const { address, type } = show([BRAND], { shown_id: "a/b?c" });
  type("brand", " São Paulo & co=1# ");
  expect(address()).toBe("/go/a%2Fb%3Fc?brand=S%C3%A3o+Paulo+%26+co%3D1%23");
  expect(new URL(address()!, "http://localhost").searchParams.get("brand")).toBe("São Paulo & co=1#");
});

test("server text is never inserted as HTML", () => {
  const html = "<img src=x onerror=alert(1)>";
  const { card } = show([{ ...BRAND, name: html, label: html, value: html }], { title: html, button: html });
  expect(card.querySelector("img")).toBeNull();
  expect(card.querySelector("h2")?.textContent).toBe(html);
  expect(card.querySelector("a")?.textContent).toBe(html);
  expect(card.querySelector("label")?.textContent).toBe(`${html} (required)`);
  expect(card.querySelector("input")?.value).toBe(html);
});
