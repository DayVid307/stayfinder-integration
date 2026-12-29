import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Card } from "../shared/api";
import { renderWithTheme } from "../shared/test-render";
import { App } from "./app";

// The network and the clock are the only things replaced, so these tests cover the whole page.
const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
vi.spyOn(console, "warn").mockImplementation(() => {});

const SECONDS = 15;
const STAYBOOK = {
  domain: "staybook.example",
  gather_info_seconds: SECONDS,
  fields: { brand: "city", day: "from" },
};
const AGODO = { ...STAYBOOK, domain: "agodo.example", fields: { brand: "place", day: "arrive" } };
const card = (title: string): Card => ({
  shown_id: `shown-${title}`,
  offer_id: "shoes",
  title,
  button: "See shoes",
  details: [{ name: "brand", label: "Brand", type: "text", required: true, value: "Acme" }],
});

/** The listed sites, and what the server answers to an offer request. Tests replace them. */
let vendors: object[];
let answerOffer: () => Promise<Response>;
const offer = (value: Card | null) => Response.json({ offer: value });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true }); // also moves by itself, for findBy and waitFor
  localStorage.clear();
  vendors = [STAYBOOK];
  answerOffer = async () => offer(card("Shoes"));
  fetchMock.mockReset().mockImplementation(async (path) => {
    if (path === "/api/chat/suggestions") return Response.json({ sentences: [] });
    if (path === "/api/site-rules") {
      return Response.json({ offers: [{ offer_id: "shoes", priority: 1, must_have: ["brand"], vendors }] });
    }
    if (path === "/api/chat") return Response.json({ reply: "Hello", offer: null });
    return answerOffer();
  });
});

afterEach(() => void vi.useRealTimers());

const endTimer = () => act(() => vi.advanceTimersByTimeAsync(SECONDS * 1000));

function openApp() {
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  // StrictMode runs every effect twice, which would show up as a second offer request.
  renderWithTheme(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  const click = (name: string) => user.click(button(name));
  /** Opens a site from the new tab page and searches for the trip its form suggests. */
  const searchOn = async (site: string) => {
    await click(site);
    await click("Search");
  };
  /** The same, and waits until the popup appears. */
  const getOffer = async () => {
    await searchOn("StayBook");
    await endTimer();
    return findPopup();
  };
  return { user, click, searchOn, getOffer };
}

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const disabled = () => ["Back", "Forward", "Reload"].filter((name) => button(name).disabled);
const address = () => screen.getByLabelText<HTMLInputElement>("Address").value;
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const results = () => screen.getByRole("heading", { name: /^Hotels in/ }).textContent;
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
  expect(address()).toBe("https://www.staybook.example/");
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

test("a search leads to a popup, and only clicking it opens the card", async () => {
  const { user, getOffer } = openApp();
  await user.click(await getOffer());
  const link = screen.getByRole("link", { name: "See shoes" });
  expect(link.getAttribute("href")).toBe("/go/shown-Shoes?brand=Acme");
  expect(offerRequests()).toHaveLength(1); // none for opening the popup
});

test("the card is hidden until the popup is clicked, and typed details survive closing it and staying on the site", async () => {
  const { user, click, getOffer } = openApp();
  const link = () => screen.queryByRole("link", { name: "See shoes" });
  const popupButton = await getOffer();
  expect(link()).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("Offer from your browser: Shoes");

  await user.click(popupButton);
  await user.type(screen.getByLabelText(/^Brand/), " shoes");
  await click("Close card");
  expect(link()).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(popupButton));

  await user.keyboard("{Enter}");
  expect(link()?.getAttribute("href")).toBe("/go/shown-Shoes?brand=Acme+shoes");
  await user.click(screen.getByLabelText(/^Brand/));
  await user.keyboard("{Escape}");
  expect(link()).toBeNull();
  expect(popup()).toBe(popupButton); // only shrunk

  await user.clear(screen.getByLabelText(/^City/));
  await user.type(screen.getByLabelText(/^City/), "Oslo{Enter}");
  expect(results()).toBe("Hotels in Oslo");
  await click("Reload");
  await user.click(popupButton);
  expect(link()?.getAttribute("href")).toBe("/go/shown-Shoes?brand=Acme+shoes");
});

test.each(["mouse", "keyboard"])("the popup is dismissed with the %s", async (how) => {
  const { user, click, getOffer } = openApp();
  const popupButton = await getOffer();
  if (how === "mouse") {
    await user.click(popupButton);
    await click("Dismiss offer");
  } else {
    popupButton.focus();
    await user.tab(); // past the closed card
    expect(document.activeElement).toBe(button("Dismiss offer"));
    await user.keyboard("{Enter}");
  }
  expect(popup()).toBeNull();
  expect(screen.queryByRole("link", { name: "See shoes" })).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("");
  expect(document.activeElement).toBe(screen.getByRole("main"));

  await click("Reload"); // the same site doesn't bring it back
  await endTimer();
  expect(offerRequests()).toHaveLength(1);
});

test("the popup appears on the site's home page too, and leaving the site removes it for good", async () => {
  const { click, searchOn } = openApp();
  await searchOn("StayBook");
  await click("Back");
  expect(address()).toBe("https://www.staybook.example/");
  await endTimer();
  await findPopup();
  await click("Back");
  expect(heading()).toBe("Where to next?");
  expect(popup()).toBeNull();
  await click("Forward");
  await endTimer();
  expect(popup()).toBeNull();
  expect(offerRequests()).toHaveLength(1);
});

test("a search on another site after leaving gives only that site's offer and details", async () => {
  vendors = [STAYBOOK, AGODO];
  const { click, searchOn } = openApp();
  await searchOn("StayBook");
  await click("Back");
  await click("Back");
  await click("Agodo");
  await click("Clear dates");
  await click("Search");
  await endTimer();
  await findPopup();
  expect(offerRequests()).toHaveLength(1);
  expect(offerRequests()[0]).toMatchObject({ domain: "agodo.example", details: { brand: "São Paulo" } });
  expect(offerRequests()[0].details).not.toHaveProperty("day"); // StayBook's date is gone
});

test("a site that isn't listed gets no popup and no request", async () => {
  const { searchOn } = openApp();
  await searchOn("Agodo");
  await endTimer();
  expect(offerRequests()).toEqual([]);
  expect(popup()).toBeNull();
});

test("a home page shows no popup and makes no offer request", async () => {
  const { click } = openApp();
  await click("StayBook");
  await endTimer();
  expect(offerRequests()).toEqual([]);
  expect(popup()).toBeNull();
});

test("another search is a new page and keeps the offer", async () => {
  const { user, click, getOffer } = openApp();
  const before = await getOffer();
  await user.clear(screen.getByLabelText(/^City/));
  await user.type(screen.getByLabelText(/^City/), "Oslo{Enter}");
  expect(results()).toBe("Hotels in Oslo");
  await click("Back");
  expect(results()).toBe("Hotels in Rome");
  expect(popup()).toBe(before);
});

test("the mock browser's reload button doesn't stop the timer or remove the offer", async () => {
  const { click, searchOn } = openApp();
  await searchOn("StayBook");
  await click("Reload");
  await endTimer();
  const before = await findPopup();
  await click("Reload");
  await endTimer();
  expect(popup()).toBe(before);
  expect(offerRequests()).toHaveLength(1);
});

test("the same search again changes nothing", async () => {
  const { click, getOffer } = openApp();
  const before = await getOffer();
  await click("Search");
  expect(popup()).toBe(before);
  expect(offerRequests()).toHaveLength(1);
  await click("Back"); // to the home page, so no second entry was added
  expect(address()).toBe("https://www.staybook.example/");
});

test("a failed offer request leaves the site as it was", async () => {
  answerOffer = () => Promise.reject(new TypeError("Failed to fetch"));
  const { searchOn } = openApp();
  await searchOn("StayBook");
  await endTimer();
  await waitFor(() => expect(console.warn).toHaveBeenCalled());
  expect(heading()).toBe("StayBook");
  expect(popup()).toBeNull();
});

test("the conversation, a half-typed message and the user survive collapsing and opening a site", async () => {
  const { user, click, getOffer } = openApp();
  const message = () => screen.queryByRole<HTMLInputElement>("textbox", { name: "Message" });
  await user.type(message()!, "hi{Enter}");
  await screen.findByText("Hello");
  await user.type(message()!, "half a mess");

  await click("Assistant");
  expect(button("Assistant").getAttribute("aria-expanded")).toBe("false");
  expect(message()).toBeNull(); // hidden from the keyboard and screen readers too
  await getOffer();
  await click("Assistant");

  expect(button("Assistant").getAttribute("aria-expanded")).toBe("true");
  expect(message()?.value).toBe("half a mess");
  expect(screen.getByRole("log").textContent).toBe("hiHello");
  expect(bodies("/api/chat")[0].user_id).toBe(offerRequests()[0].user_id);
});
