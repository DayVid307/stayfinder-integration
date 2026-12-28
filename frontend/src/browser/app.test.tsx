import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import type { Card } from "../shared/api";
import { renderWithTheme } from "../shared/test-render";
import { App } from "./app";

// The network is the only thing replaced, so these tests cover the whole page.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
vi.spyOn(console, "warn").mockImplementation(() => {});

const RULES = [
  { offer_id: "shoes", priority: 1, vendors: [{ domain: "staybook.example", fields: { brand: "city" } }] },
];
const card = (title: string): Card => ({
  shown_id: `shown-${title}`,
  offer_id: "shoes",
  title,
  button: "See shoes",
  details: [{ name: "brand", label: "Brand", type: "text", required: true, value: "Acme" }],
});

/** What the server answers to an offer request. Tests replace it. */
let answerOffer: () => Promise<Response>;
const offer = (value: Card | null) => Response.json({ offer: value });

beforeEach(() => {
  localStorage.clear();
  answerOffer = async () => offer(card("Shoes"));
  fetchMock.mockReset().mockImplementation(async (path) => {
    if (path === "/api/chat/suggestions") return Response.json({ sentences: [] });
    if (path === "/api/site-rules") return Response.json({ offers: RULES });
    if (path === "/api/chat") return Response.json({ reply: "Hello", offer: null });
    return answerOffer();
  });
});

function openApp() {
  const user = userEvent.setup();
  // StrictMode runs every effect twice, which would show up as a second offer request.
  renderWithTheme(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  return { user, click: (name: string) => user.click(button(name)) };
}

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const disabled = () => ["Back", "Forward", "Reload"].filter((name) => button(name).disabled);
const address = () => screen.getByLabelText<HTMLInputElement>("Address").value;
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const popup = () => screen.queryByRole("button", { name: /Offer from your browser/ });
const findPopup = () => screen.findByRole("button", { name: /Offer from your browser/ });
const bodies = (path: string) =>
  fetchMock.mock.calls.filter(([each]) => each === path).map(([, options]) => JSON.parse(String(options?.body)));
const offerRequests = () => bodies("/api/offers/site");

test("starts on the new tab page, with nowhere to go", () => {
  openApp();
  expect(heading()).toBe("Where to next?");
  expect(address()).toBe("");
  expect(screen.getByLabelText<HTMLInputElement>("Address").readOnly).toBe(true);
  expect(disabled()).toEqual(["Back", "Forward", "Reload"]);
  expect(screen.getByRole("link", { name: /Admin/ }).getAttribute("target")).toBe("_blank");
});

test("a site opens inside the window, with its name and address", async () => {
  const { click } = openApp();
  await click("StayBook");
  expect(heading()).toBe("StayBook");
  expect(document.querySelector(".tab")?.textContent).toContain("StayBook");
  expect(address()).toMatch(/^https:\/\/www\.staybook\.example\/search\?city=Rome&from=/);
  expect(disabled()).toEqual(["Forward"]);
  expect(document.activeElement).toBe(screen.getByRole("main"));
});

test("back and forward move through the history, and opening a site drops what was ahead", async () => {
  const { click } = openApp();
  await click("StayBook");
  await click("Back");
  expect(heading()).toBe("Where to next?");
  expect(disabled()).toEqual(["Back", "Reload"]);
  await click("Forward");
  expect(heading()).toBe("StayBook");
  await click("Back");
  await click("Agodo");
  expect(heading()).toBe("Agodo");
  expect(disabled()).toEqual(["Forward"]);
});

test("a matching site shows a popup, and only clicking it opens the card", async () => {
  const { user, click } = openApp();
  await click("StayBook");
  await user.click(await findPopup());
  const link = screen.getByRole("link", { name: "See shoes" });
  expect(link.getAttribute("href")).toBe("/go/shown-Shoes?brand=Acme");
  expect(offerRequests()).toHaveLength(1); // one per visit, and none for opening the popup
});

test("the card is hidden until the popup is clicked, and typed details survive closing it", async () => {
  const { user, click } = openApp();
  const link = () => screen.queryByRole("link", { name: "See shoes" });
  await click("StayBook");
  const popupButton = await findPopup();
  expect(link()).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Offer from your browser: Shoes");

  await user.click(popupButton);
  await user.type(screen.getByLabelText(/^Brand/), " shoes");
  await click("Close offer");
  expect(link()).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(popupButton));

  await user.keyboard("{Enter}");
  expect(link()?.getAttribute("href")).toBe("/go/shown-Shoes?brand=Acme+shoes");
  await user.click(screen.getByLabelText(/^Brand/));
  await user.keyboard("{Escape}");
  expect(link()).toBeNull();
});

test("a site that isn't listed gets no popup and no request", async () => {
  const { click } = openApp();
  await click("Agodo");
  await waitFor(() => expect(localStorage.getItem("site_rules")).not.toBeNull());
  expect(offerRequests()).toEqual([]);
  expect(popup()).toBeNull();
});

test("leaving removes the popup, and every visit is a new conversation of the same user", async () => {
  const { click } = openApp();
  await click("StayBook");
  await findPopup();
  await click("Back");
  expect(popup()).toBeNull();
  await click("Forward");
  await findPopup();
  await click("Reload");
  await findPopup();
  const requests = offerRequests();
  expect(requests).toHaveLength(3);
  expect(new Set(requests.map((body) => body.conversation_id)).size).toBe(3);
  expect(new Set(requests.map((body) => body.user_id)).size).toBe(1);
});

test("an answer that arrives after leaving is ignored", async () => {
  const answers: ((response: Response) => void)[] = [];
  answerOffer = () => new Promise((resolve) => answers.push(resolve));
  const { click } = openApp();
  await click("StayBook");
  await waitFor(() => expect(answers).toHaveLength(1));
  await click("Reload");
  await waitFor(() => expect(answers).toHaveLength(2));

  answers[1]!(offer(card("New")));
  expect((await findPopup()).textContent).toContain("New");
  answers[0]!(offer(card("Late")));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(popup()?.textContent).toContain("New");
});

test("a failed offer request leaves the site as it was", async () => {
  answerOffer = () => Promise.reject(new TypeError("Failed to fetch"));
  const { click } = openApp();
  await click("StayBook");
  await waitFor(() => expect(console.warn).toHaveBeenCalled());
  expect(heading()).toBe("StayBook");
  expect(popup()).toBeNull();
});

test("the conversation, a half-typed message and the user survive collapsing and opening a site", async () => {
  const { user, click } = openApp();
  const message = () => screen.queryByRole<HTMLInputElement>("textbox", { name: "Message" });
  await user.type(message()!, "hi{Enter}");
  await screen.findByText("Hello");
  await user.type(message()!, "half a mess");

  await click("Assistant");
  expect(button("Assistant").getAttribute("aria-expanded")).toBe("false");
  expect(message()).toBeNull(); // hidden from the keyboard and screen readers too
  await click("StayBook");
  await findPopup();
  await click("Assistant");

  expect(button("Assistant").getAttribute("aria-expanded")).toBe("true");
  expect(message()?.value).toBe("half a mess");
  expect(screen.getByRole("log").textContent).toBe("hiHello");
  expect(bodies("/api/chat")[0].user_id).toBe(offerRequests()[0].user_id);
});
