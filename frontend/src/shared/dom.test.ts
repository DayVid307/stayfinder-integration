import { expect, test } from "vitest";
import { element } from "./dom";

test("creates an element with a class and children", () => {
  const item = element("li", "item new", "Read ", element("strong", "", "this"));
  expect(item.outerHTML).toBe('<li class="item new">Read <strong>this</strong></li>');
});

test("leaves the class out when there is none", () => {
  expect(element("p").outerHTML).toBe("<p></p>");
});

test("inserts strings as text, not HTML", () => {
  const text = "<img src=x onerror=alert(1)>";
  const paragraph = element("p", "", text);
  expect(paragraph.textContent).toBe(text);
  expect(paragraph.children).toHaveLength(0);
});
