import { expect, test } from "vitest";
import { showPlaceholder } from "./placeholder";

test("shows the title as text, not HTML", () => {
  document.body.innerHTML = "<main></main>";
  showPlaceholder("<b>Chat</b>");
  expect(document.querySelector("h1")?.textContent).toBe("<b>Chat</b>");
  expect(document.querySelector("b")).toBeNull();
});
