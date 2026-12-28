import { createSamplePage, SAMPLE_SITES, sampleAddress } from "./sample-sites";
import { showSiteOffer } from "./site-offer";

const siteId = location.pathname.split("/").pop() ?? "";
const site = SAMPLE_SITES[siteId];

if (site) {
  const today = new Date();
  const address = sampleAddress(site, today);

  document.title = site.name;
  document.body.classList.add(siteId); // picks the site's colours
  document.querySelector("#address")?.append(address);
  document.querySelector("main")?.append(...createSamplePage(site, today));

  // A real browser would pass the address of the open tab.
  void showSiteOffer(address);
}
