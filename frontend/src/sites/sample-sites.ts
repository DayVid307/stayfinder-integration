import { element } from "../shared/dom";

/** An invented hotel site. `parameters` are the names it uses in its own addresses. */
interface SampleSite {
  name: string;
  slogan: string;
  host: string;
  parameters: { city: string; arrival: string; departure: string; guests: string };
  search: { city: string; daysAhead: number; nights: number; guests: number };
  hotels: { name: string; description: string; price: string }[];
}

export const SAMPLE_SITES: Record<string, SampleSite> = {
  staybook: {
    name: "StayBook",
    slogan: "Book your next stay",
    host: "www.staybook.example",
    parameters: { city: "city", arrival: "from", departure: "to", guests: "guests" },
    search: { city: "Rome", daysAhead: 14, nights: 3, guests: 2 },
    hotels: [
      { name: "Hotel Aurelia", description: "Quiet rooms near the old town", price: "€142 per night" },
      { name: "Casa del Ponte", description: "Family-run, breakfast included", price: "€118 per night" },
      { name: "The Seven Steps", description: "Rooftop bar and city views", price: "€189 per night" },
    ],
  },
  agodo: {
    name: "Agodo",
    slogan: "Rooms everywhere, every day",
    host: "www.agodo.example",
    parameters: { city: "place", arrival: "arrive", departure: "leave", guests: "adults" },
    search: { city: "São Paulo", daysAhead: 21, nights: 2, guests: 2 },
    hotels: [
      { name: "Jardim Suites", description: "Large rooms beside the park", price: "€96 per night" },
      { name: "Hotel Avenida Nove", description: "Five minutes from the metro", price: "€74 per night" },
      { name: "Pousada Azul", description: "Small guesthouse with a garden", price: "€61 per night" },
    ],
  },
};

/** The address this search would have on the real site. Its dates are always after `today`. */
export function sampleAddress({ host, parameters, search }: SampleSite, today: Date): string {
  const query = new URLSearchParams({
    [parameters.city]: search.city,
    [parameters.arrival]: dateAfter(today, search.daysAhead),
    [parameters.departure]: dateAfter(today, search.daysAhead + search.nights),
    [parameters.guests]: String(search.guests),
  });
  return `https://${host}/search?${query}`;
}

/** The site's page content: a header, the search and its results. */
export function createSamplePage({ name, slogan, search, hotels }: SampleSite, today: Date): Node[] {
  const arrival = dateAfter(today, search.daysAhead);
  const departure = dateAfter(today, search.daysAhead + search.nights);
  const results = hotels.map((hotel) =>
    element(
      "li",
      "",
      element("h3", "", hotel.name),
      element("p", "", hotel.description),
      element("strong", "", hotel.price),
    ),
  );
  return [
    element("header", "", element("h1", "", name), element("p", "", slogan)),
    element("h2", "", `Hotels in ${search.city}`),
    element("p", "", `${arrival} to ${departure}, ${search.guests} guests`),
    element("ul", "", ...results),
  ];
}

/** YYYY-MM-DD, counted from the user's own date. UTC has no clock changes, so no day is skipped. */
function dateAfter(today: Date, days: number): string {
  const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + days));
  return date.toISOString().slice(0, 10);
}
