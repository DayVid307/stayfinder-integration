const USER_ID_KEY = "user_id";

/** A random ID. crypto.randomUUID would be shorter, but only exists on HTTPS and localhost. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** For the chat page: every load acts as a new user. */
export function startNewUser(): string {
  const userId = newId();
  // localStorage is shared between tabs, so vendor pages see the same user.
  localStorage.setItem(USER_ID_KEY, userId);
  return userId;
}

/** For vendor pages: the chat's user, or a new one if the chat was never opened. */
export function currentUserId(): string {
  return localStorage.getItem(USER_ID_KEY) || startNewUser();
}
