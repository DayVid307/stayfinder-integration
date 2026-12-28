import type { SampleSite } from "./sample-sites";

/** The site's first letter on its own color, like the small icon in a browser tab. */
export function SiteIcon({ site }: { site: SampleSite }) {
  return (
    <span className="site-icon" style={{ background: site.color }} aria-hidden>
      {site.name[0]}
    </span>
  );
}
