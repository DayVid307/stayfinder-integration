import { fireEvent, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import type { Card, CardDetail } from "./api";
import { OfferCard } from "./offer-card";
import { renderWithTheme } from "./test-render";

// An invented offer, to show that the card isn't written for one partner.
const BRAND: CardDetail = { name: "brand", label: "Brand", type: "text", required: true, value: "Acme" };
const SIZE: CardDetail = { name: "size", label: "Size", type: "number", required: true, value: "42" };
const NEEDED_BY: CardDetail = { name: "by", label: "Needed by", type: "date", required: true, value: "2027-01-08" };

function show(details: CardDetail[], changes: Partial<Card> = {}) {
  const card = { shown_id: "shown-1", offer_id: "shoes", title: "Shoes from Acme", button: "See shoes", details };
  const { container } = renderWithTheme(<OfferCard card={{ ...card, ...changes }} />);
  const link = screen.getByRole<HTMLAnchorElement>("link");
  return {
    container,
    link,
    hint: () => screen.queryByText("Some details are missing or not valid."),
    address: () => link.getAttribute("href"),
    type(name: string, value: string) {
      fireEvent.input(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    },
  };
}

test("a complete card links to the click address in a new tab, with every detail", () => {
  const { link, hint, address } = show([BRAND, SIZE, NEEDED_BY]);
  expect(screen.getByRole("heading").textContent).toBe("Shoes from Acme");
  expect(link.textContent).toBe("See shoes");
  expect(address()).toBe("/go/shown-1?brand=Acme&size=42&by=2027-01-08");
  expect(link.target).toBe("_blank");
  expect(link.rel).toBe("noopener");
  expect(link.getAttribute("aria-disabled")).toBe("false");
  expect(hint()).toBeNull();
});

test("each detail has a labelled input of its own type, filled when the value is known", () => {
  show([BRAND, { ...SIZE, value: null }, { ...NEEDED_BY, required: false }]);
  const fields = [/^Brand/, /^Size/, /^Needed by/].map((label) => {
    const input = screen.getByLabelText<HTMLInputElement>(label);
    return [input.type, input.required, input.value];
  });
  expect(fields).toEqual([
    ["text", true, "Acme"],
    ["number", true, ""],
    ["date", false, "2027-01-08"],
  ]);
});

test("the link works only after the last missing detail is filled", () => {
  const { link, hint, address, type } = show([BRAND, { ...SIZE, value: null }, { ...NEEDED_BY, value: null }]);
  expect(address()).toBeNull();
  expect(link.getAttribute("aria-disabled")).toBe("true");
  expect(hint()).not.toBeNull();

  type("size", "42");
  expect(address()).toBeNull();
  type("by", "2027-01-08");
  expect(address()).toBe("/go/shown-1?brand=Acme&size=42&by=2027-01-08");
  expect(hint()).toBeNull();
});

test("editing a filled detail updates the link but not the title, and clearing it disables the link", () => {
  const { address, type } = show([BRAND]);
  type("brand", "Other");
  expect(address()).toBe("/go/shown-1?brand=Other");
  expect(screen.getByRole("heading").textContent).toBe("Shoes from Acme");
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

test("an optional detail that isn't valid blocks the link", () => {
  const { address, type } = show([BRAND, { ...SIZE, required: false, value: null }]);
  type("size", "2.5");
  expect(address()).toBeNull();
});

test("special characters are encoded, and surrounding spaces removed", () => {
  const { address, type } = show([BRAND], { shown_id: "a/b?c" });
  type("brand", " São Paulo & co=1# ");
  expect(address()).toBe("/go/a%2Fb%3Fc?brand=S%C3%A3o+Paulo+%26+co%3D1%23");
  expect(new URL(address()!, "http://localhost").searchParams.get("brand")).toBe("São Paulo & co=1#");
});

test("server text is never inserted as HTML", () => {
  const html = "<img src=x onerror=alert(1)>";
  const { container, link } = show([{ ...BRAND, name: html, label: html, value: html }], { title: html, button: html });
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByRole("heading").textContent).toBe(html);
  expect(link.textContent).toBe(html);
  expect(container.querySelector("label")?.textContent).toContain(html);
  expect(container.querySelector("input")?.value).toBe(html);
});
