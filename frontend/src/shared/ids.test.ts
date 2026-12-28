import { beforeEach, expect, test } from "vitest";
import { currentUserId, newId, startNewUser } from "./ids";

beforeEach(() => localStorage.clear());

test("IDs are random and fit the server's limit of 128 characters", () => {
  expect(newId()).toMatch(/^[0-9a-f]{32}$/);
  expect(newId()).not.toBe(newId());
});

test("each chat load is a new user, and vendor pages read the latest one", () => {
  const first = startNewUser();
  const second = startNewUser();
  expect(second).not.toBe(first);
  expect(currentUserId()).toBe(second);
});

test("a vendor page opened first creates the user and keeps it", () => {
  const userId = currentUserId();
  expect(userId).toMatch(/^[0-9a-f]{32}$/);
  expect(currentUserId()).toBe(userId);
});
