import { expect, test } from "vitest";
import { renderWithTheme } from "../shared/test-render";
import { SamplePage } from "./sample-page";
import { SAMPLE_SITES, sampleAddress } from "./sample-sites";

const staybook = SAMPLE_SITES.find((site) => site.name === "StayBook")!;
const agodo = SAMPLE_SITES.find((site) => site.name === "Agodo")!;
const at = (year: number, month: number, day: number, hour = 12) => new Date(year, month - 1, day, hour);

test("each site uses its own address and names", () => {
  const today = at(2027, 1, 8);
  expect(sampleAddress(staybook, today)).toBe(
    "https://www.staybook.example/search?city=Rome&from=2027-01-22&to=2027-01-25&guests=2",
  );
  expect(sampleAddress(agodo, today)).toBe(
    "https://www.agodo.example/search?place=S%C3%A3o+Paulo&arrive=2027-01-29&leave=2027-01-31&adults=2",
  );
});

test.each([
  ["the end of a year", at(2026, 12, 28), "2027-01-11", "2027-01-14"],
  ["a leap day", at(2028, 2, 14), "2028-02-28", "2028-03-02"],
  ["clocks going forward", at(2027, 3, 14), "2027-03-28", "2027-03-31"],
  ["just after midnight", at(2027, 6, 1, 0), "2027-06-15", "2027-06-18"],
  ["just before midnight", at(2027, 6, 1, 23), "2027-06-15", "2027-06-18"],
  ["years later", at(2040, 5, 1), "2040-05-15", "2040-05-18"],
])("dates are ahead of today: %s", (_case, today, from, to) => {
  const { searchParams } = new URL(sampleAddress(staybook, today));
  expect([searchParams.get("from"), searchParams.get("to")]).toEqual([from, to]);
});

test("the page shows the same search as its address", () => {
  renderWithTheme(<SamplePage site={agodo} today={at(2027, 1, 8)} />);
  expect(document.querySelector("h1")?.textContent).toBe("Agodo");
  expect(document.querySelector("h2")?.textContent).toBe("Hotels in São Paulo");
  expect(document.body.textContent).toContain("2027-01-29 to 2027-01-31, 2 guests");
  expect(document.querySelectorAll("li")).toHaveLength(3);
});
