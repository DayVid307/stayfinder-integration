import { Text, Title, UnstyledButton } from "@mantine/core";
import { SAMPLE_SITES, type SampleSite } from "../sites/sample-sites";
import { SiteIcon } from "../sites/site-icon";

export function NewTabPage({ onOpen }: { onOpen: (site: SampleSite) => void }) {
  return (
    <div className="new-tab-page">
      <Title order={1}>Where to next?</Title>
      <Text c="gray.7">Open a site, or ask the assistant.</Text>
      <div className="site-links">
        {SAMPLE_SITES.map((site) => (
          <UnstyledButton key={site.name} className="site-link" onClick={() => onOpen(site)}>
            <SiteIcon site={site} />
            {site.name}
          </UnstyledButton>
        ))}
      </div>
    </div>
  );
}
