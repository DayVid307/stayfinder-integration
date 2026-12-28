import { expect, test } from "vitest";
import { newId } from "./ids";

test("IDs are random and fit the server's limit of 128 characters", () => {
  expect(newId()).toMatch(/^[0-9a-f]{32}$/);
  expect(newId()).not.toBe(newId());
});
