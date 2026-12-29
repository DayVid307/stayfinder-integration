/**
 * An invented hotel site. `parameters` are the names it uses in its own addresses, and
 * `suggestion` is the trip its home page suggests.
 */
export interface SampleSite {
  name: string;
  color: string;
  slogan: string;
  host: string;
  parameters: { city: string; arrival: string; departure: string; guests: string };
  suggestion: { city: string; daysAhead: number; nights: number; guests: number };
  hotels: { name: string; description: string; price: string }[];
}

export const SAMPLE_SITES: SampleSite[] = [
  {
    name: "StayBook",
    color: "#0f5f56",
    slogan: "Book your next stay",
    host: "www.staybook.example",
    parameters: { city: "city", arrival: "from", departure: "to", guests: "guests" },
    suggestion: { city: "Rome", daysAhead: 14, nights: 3, guests: 2 },
    hotels: [
      { name: "Hotel Aurelia", description: "Quiet rooms near the old town", price: "€142 per night" },
      { name: "Casa del Ponte", description: "Family-run, breakfast included", price: "€118 per night" },
      { name: "The Seven Steps", description: "Rooftop bar and city views", price: "€189 per night" },
    ],
  },
  {
    name: "Agodo",
    color: "#8a2b52",
    slogan: "Rooms everywhere, every day",
    host: "www.agodo.example",
    parameters: { city: "place", arrival: "arrive", departure: "leave", guests: "adults" },
    suggestion: { city: "São Paulo", daysAhead: 21, nights: 2, guests: 2 },
    hotels: [
      { name: "Jardim Suites", description: "Large rooms beside the park", price: "€96 per night" },
      { name: "Hotel Avenida Nove", description: "Five minutes from the metro", price: "€74 per night" },
      { name: "Pousada Azul", description: "Small guesthouse with a garden", price: "€61 per night" },
    ],
  },
];

/** What the user searches for, as text. An empty value was left out. */
export interface Search {
  city: string;
  arrival: string;
  departure: string;
  guests: string;
}

/** The sample site at this address, or null for the new tab page. */
export function siteAt(address: string): SampleSite | null {
  return SAMPLE_SITES.find((site) => address.startsWith(homeAddress(site))) ?? null;
}

export function homeAddress(site: SampleSite): string {
  return `https://${site.host}/`;
}

/** The address of a search on this site. Values the user left out are left out here too. */
export function searchAddress({ host, parameters }: SampleSite, search: Search): string {
  const query = new URLSearchParams();
  for (const name of ["city", "arrival", "departure", "guests"] as const) {
    const value = search[name].trim();
    if (value) query.set(parameters[name], value);
  }
  return `https://${host}/search?${query}`;
}

/** The search in an address. Its values are empty on the home page. */
export function readSearch({ parameters }: SampleSite, address: string): Search {
  const query = new URL(address).searchParams;
  return {
    city: query.get(parameters.city) ?? "",
    arrival: query.get(parameters.arrival) ?? "",
    departure: query.get(parameters.departure) ?? "",
    guests: query.get(parameters.guests) ?? "",
  };
}

/** The trip suggested on the home page. Its dates are always after `today`. */
export function suggestedSearch({ suggestion }: SampleSite, today: Date): Search {
  return {
    city: suggestion.city,
    arrival: dateAfter(today, suggestion.daysAhead),
    departure: dateAfter(today, suggestion.daysAhead + suggestion.nights),
    guests: String(suggestion.guests),
  };
}

/** YYYY-MM-DD, counted from the user's own date. UTC has no clock changes, so no day is skipped. */
function dateAfter(today: Date, days: number): string {
  const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + days));
  return date.toISOString().slice(0, 10);
}
