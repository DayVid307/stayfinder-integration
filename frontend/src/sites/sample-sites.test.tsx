import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { renderWithTheme } from "../shared/test-render";
import { SamplePage } from "./sample-page";
import { homeAddress, SAMPLE_SITES, searchAddress, siteAt, suggestedSearch } from "./sample-sites";

const staybook = SAMPLE_SITES.find((site) => site.name === "StayBook")!;
const agodo = SAMPLE_SITES.find((site) => site.name === "Agodo")!;
const at = (year: number, month: number, day: number, hour = 12) => new Date(year, month - 1, day, hour);

const TODAY = at(2027, 1, 8);

test("each site uses its own address and names", () => {
  expect(searchAddress(staybook, suggestedSearch(staybook, TODAY))).toBe(
    "https://www.staybook.example/search?city=Rome&from=2027-01-22&to=2027-01-25&guests=2",
  );
  expect(searchAddress(agodo, suggestedSearch(agodo, TODAY))).toBe(
    "https://www.agodo.example/search?place=S%C3%A3o+Paulo&arrive=2027-01-29&leave=2027-01-31&adults=2",
  );
});

test("an address leads back to its site", () => {
  for (const site of SAMPLE_SITES) {
    expect(siteAt(homeAddress(site))).toBe(site);
    expect(siteAt(searchAddress(site, suggestedSearch(site, TODAY)))).toBe(site);
  }
  expect(siteAt("")).toBeNull();
});

test.each([
  ["the end of a year", at(2026, 12, 28), "2027-01-11", "2027-01-14"],
  ["a leap day", at(2028, 2, 14), "2028-02-28", "2028-03-02"],
  ["clocks going forward", at(2027, 3, 14), "2027-03-28", "2027-03-31"],
  ["just after midnight", at(2027, 6, 1, 0), "2027-06-15", "2027-06-18"],
  ["just before midnight", at(2027, 6, 1, 23), "2027-06-15", "2027-06-18"],
  ["years later", at(2040, 5, 1), "2040-05-15", "2040-05-18"],
])("dates are ahead of today: %s", (_case, today, from, to) => {
  const { arrival, departure } = suggestedSearch(staybook, today);
  expect([arrival, departure]).toEqual([from, to]);
});

function openPage(address: string) {
  const onNavigate = vi.fn();
  renderWithTheme(<SamplePage site={agodo} address={address} today={TODAY} onNavigate={onNavigate} />);
  return { user: userEvent.setup(), onNavigate };
}
const HOME = "https://www.agodo.example/";
const SEARCH = `${HOME}search`;
const field = (label: RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const formValues = () => [/^City/, /^Arrival/, /^Departure/, /^Guests/].map((label) => field(label).value);
const search = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Search" }));

test("the home page suggests a trip but shows no results", async () => {
  const { user, onNavigate } = openPage(HOME);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Agodo");
  expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  expect(formValues()).toEqual(["São Paulo", "2027-01-29", "2027-01-31", "2"]);
  await search(user);
  const query = "place=S%C3%A3o+Paulo&arrive=2027-01-29&leave=2027-01-31&adults=2";
  expect(onNavigate.mock.calls).toEqual([[`${SEARCH}?${query}`]]);
});

test("empty fields are left out of the address, and Enter searches", async () => {
  const { user, onNavigate } = openPage(HOME);
  await user.click(screen.getByRole("button", { name: "Clear dates" }));
  await user.clear(field(/^Guests/));
  await user.clear(field(/^City/));
  await user.type(field(/^City/), " Oslo {Enter}");
  expect(onNavigate.mock.calls).toEqual([[`${SEARCH}?place=Oslo`]]);
});

test("the city is required", async () => {
  const { user, onNavigate } = openPage(HOME);
  await user.clear(field(/^City/));
  await search(user);
  expect(onNavigate).not.toHaveBeenCalled();
});

test.each([
  ["arrive=2027-02-01&leave=2027-02-03&adults=1", "2027-02-01 to 2027-02-03, 1 guest"],
  ["adults=3", "Any dates, 3 guests"],
  ["arrive=2027-02-01", "From 2027-02-01"],
  ["leave=2027-02-03", "Until 2027-02-03"],
  ["", "Any dates"],
])("the results say only what the address says: %s", (query, trip) => {
  openPage(`${SEARCH}?place=Oslo&${query}`);
  const heading = screen.getByRole("heading", { level: 2 });
  expect(heading.textContent).toBe("Hotels in Oslo");
  expect(heading.nextElementSibling?.textContent).toBe(trip);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});

test("after a search the form keeps what was searched, not the suggestion", () => {
  openPage(`${SEARCH}?place=Oslo`);
  expect(formValues()).toEqual(["Oslo", "", "", ""]);
});
