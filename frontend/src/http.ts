const TIMEOUT_MS = 10_000;

/** The server answered with an error status. `detail` is its explanation, if it gave one. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string | null,
  ) {
    super(detail ?? `The server replied ${status}`);
  }
}

/**
 * Calls our API and returns the JSON reply. Sends a POST when there is a body and a GET
 * otherwise. For a POST without a body: requestJson(path, undefined, "POST").
 *
 * Throws HttpError for an error status, and the browser's own error if there is no
 * connection, no answer in 10 seconds, or the reply isn't JSON.
 */
export async function requestJson<Reply>(
  path: string,
  body?: unknown,
  method: "GET" | "POST" = body === undefined ? "GET" : "POST",
): Promise<Reply> {
  const options: RequestInit = { method, signal: AbortSignal.timeout(TIMEOUT_MS) };
  if (body !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  if (!response.ok) throw new HttpError(response.status, await readDetail(response));
  return (await response.json()) as Reply;
}

/** FastAPI explains errors as {"detail": "..."}. For invalid input, `detail` is a list instead. */
async function readDetail(response: Response): Promise<string | null> {
  try {
    const { detail } = await response.json();
    return typeof detail === "string" ? detail : null;
  } catch {
    return null; // not JSON, such as a plain "Internal Server Error"
  }
}
