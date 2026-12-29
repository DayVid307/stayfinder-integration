import { Paper, Text, Title } from "@mantine/core";
import { IconBed } from "@tabler/icons-react";
import { readSearch, type SampleSite, type Search, searchAddress, suggestedSearch } from "./sample-sites";
import { SearchForm } from "./search-form";

interface Props {
  site: SampleSite;
  address: string;
  today: Date;
  onNavigate: (address: string) => void;
}

/**
 * The site's home page, or the results of the search in its address. It knows nothing about
 * our offers.
 */
export function SamplePage({ site, address, today, onNavigate }: Props) {
  const search = readSearch(site, address);
  const hasSearched = search.city !== "";
  return (
    <>
      <header className="site-header" style={{ background: site.color }}>
        <Title order={1} size="h2">
          {site.name}
        </Title>
        <Text>{site.slogan}</Text>
      </header>
      <div className="site-content">
        <SearchForm
          key={address} // starts again with the values of the new page
          initial={hasSearched ? search : suggestedSearch(site, today)}
          color={site.color}
          onSearch={(newSearch) => onNavigate(searchAddress(site, newSearch))}
        />
        {hasSearched && <Results site={site} search={search} />}
      </div>
    </>
  );
}

function Results({ site, search }: { site: SampleSite; search: Search }) {
  return (
    <>
      <Title order={2} size="h3">
        Hotels in {search.city}
      </Title>
      <Text c="gray.7">{describeTrip(search)}</Text>
      <ul className="hotels">
        {site.hotels.map((hotel) => (
          <Paper key={hotel.name} component="li" className="hotel" withBorder>
            <div className="hotel-picture" style={{ background: site.color }}>
              <IconBed size={36} aria-hidden />
            </div>
            <div className="hotel-text">
              <Title order={3} size="h5">
                {hotel.name}
              </Title>
              <Text size="sm">{hotel.description}</Text>
              <Text fw={700}>{hotel.price}</Text>
            </div>
          </Paper>
        ))}
      </ul>
    </>
  );
}

/** Says only what the user entered. */
function describeTrip({ arrival, departure, guests }: Search): string {
  let dates = "Any dates";
  if (arrival && departure) dates = `${arrival} to ${departure}`;
  else if (arrival) dates = `From ${arrival}`;
  else if (departure) dates = `Until ${departure}`;

  if (!guests) return dates;
  return `${dates}, ${guests} ${guests === "1" ? "guest" : "guests"}`;
}
