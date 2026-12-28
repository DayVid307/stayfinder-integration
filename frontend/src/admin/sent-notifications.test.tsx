import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { renderWithTheme } from "../shared/test-render";
import type { SentNotification } from "./admin-api";
import { sent } from "./admin-samples";
import { SentNotifications } from "./sent-notifications";

const HTML = "<img src=x onerror=alert(1)>";

/** Shows the entries and returns the text of every cell, row by row, without the headings. */
function show(...entries: SentNotification[]): (string | null)[][] {
  renderWithTheme(<SentNotifications entries={entries} busy={false} onResend={() => {}} onCopy={() => {}} />);
  const [, ...rows] = screen.getAllByRole("row");
  return rows.map((row) => Array.from(row.children, (cell) => cell.textContent));
}

test.each([
  [{}, "Accepted (200)"],
  [{ status_code: 403, response_body: "Wrong signature" }, "Refused (403)Wrong signature"],
  [{ status_code: 500, response_body: "" }, "Refused (500)no reason given"],
  [{ status_code: null, error: "Could not connect" }, "No answerCould not connect"],
  [{ status_code: null }, "No result yet"],
])("shows the result of a notification: %o", (changes, text) => {
  expect(show({ ...sent, ...changes })[0]?.[1]).toBe(text);
});

test("shows a notification's origin, and left out and empty values", () => {
  const [attempt, , values] = show({ ...sent, id: 2, resend_of: 1, subid: null, amount: "" })[0]!;
  expect(attempt).toContain("#2");
  expect(attempt).toContain("Re-send of #1");
  expect(values).toContain("subid: (left out)");
  expect(values).toContain("amount: (empty)");
});

test("says when nothing was sent", () => {
  expect(show()).toEqual([["Nothing sent yet"]]);
});

test("every value is inserted as text, never as HTML", () => {
  const values = { subid: HTML, order_id: HTML, amount: HTML, currency: HTML, sig: HTML, created_at: HTML };
  const rows = show(
    { ...sent, ...values, status_code: 400, response_body: HTML },
    { ...sent, ...values, id: 2, status_code: null, error: HTML },
  );
  for (const [, result, sentValues] of rows) {
    expect(result).toContain(HTML);
    expect(sentValues?.split(HTML)).toHaveLength(6); // all five values
  }
  expect(document.querySelector("img")).toBeNull();
});
