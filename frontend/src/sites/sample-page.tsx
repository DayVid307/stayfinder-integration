import { Paper, Text, Title } from "@mantine/core";
import { IconBed } from "@tabler/icons-react";
import { type SampleSite, searchDates } from "./sample-sites";

/** The site's page: a header, the search and its results. It knows nothing about our offers. */
export function SamplePage({ site, today }: { site: SampleSite; today: Date }) {
  const { arrival, departure } = searchDates(site, today);
  return (
    <>
      <header className="site-header" style={{ background: site.color }}>
        <Title order={1} size="h2">
          {site.name}
        </Title>
        <Text>{site.slogan}</Text>
      </header>
      <div className="site-content">
        <Title order={2} size="h3">
          Hotels in {site.search.city}
        </Title>
        <Text c="gray.7">
          {arrival} to {departure}, {site.search.guests} guests
        </Text>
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
      </div>
    </>
  );
}
