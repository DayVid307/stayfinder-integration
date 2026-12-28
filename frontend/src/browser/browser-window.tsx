import { ActionIcon, Anchor, Button, TextInput, VisuallyHidden } from "@mantine/core";
import {
  IconArrowLeft,
  IconArrowRight,
  IconExternalLink,
  IconLock,
  IconReload,
  IconSparkles,
  IconWorld,
} from "@tabler/icons-react";
import { useRef, useState } from "react";
import type { Card } from "../shared/api";
import { OfferPopup } from "../sites/offer-popup";
import { SamplePage } from "../sites/sample-page";
import { type SampleSite, sampleAddress } from "../sites/sample-sites";
import { SiteIcon } from "../sites/site-icon";
import { findSiteOffer } from "../sites/site-offer";
import { NewTabPage } from "./new-tab-page";

/** An open page: a sample site, or null for the new tab page. */
type Page = SampleSite | null;

interface Props {
  userId: string;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
}

export function BrowserWindow({ userId, assistantOpen, onToggleAssistant }: Props) {
  const [today] = useState(() => new Date());
  const [pages, setPages] = useState<Page[]>([null]); // the tab's history, oldest first
  const [position, setPosition] = useState(0); // where in the history the user is
  const [card, setCard] = useState<Card | null>(null);
  const latestVisit = useRef(0);
  const pageArea = useRef<HTMLElement>(null);

  const site = pages[position] ?? null;
  const address = site ? sampleAddress(site, today) : "";

  /**
   * Shows a page and asks for its offer. Runs from clicks, not from an effect, because React
   * may repeat an effect and every request counts towards the user's daily limit.
   */
  async function visit(newPages: Page[], newPosition: number): Promise<void> {
    latestVisit.current += 1;
    const thisVisit = latestVisit.current;
    const hasLeft = () => latestVisit.current !== thisVisit;

    setPages(newPages);
    setPosition(newPosition);
    setCard(null);
    pageArea.current?.focus(); // the clicked button may disappear or become disabled
    pageArea.current?.scrollTo(0, 0);

    const newSite = newPages[newPosition];
    if (!newSite) return;
    const newCard = await findSiteOffer(sampleAddress(newSite, today), userId, hasLeft);
    if (!hasLeft()) setCard(newCard);
  }

  /** Opening a site drops the pages that "forward" led to, as in a real browser. */
  function open(newSite: SampleSite): void {
    void visit([...pages.slice(0, position + 1), newSite], position + 1);
  }

  return (
    <div className="browser-window">
      <div className="tab-strip">
        <div className="window-dots" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <div className="tab">
          {site ? <SiteIcon site={site} /> : <IconWorld size={16} aria-hidden />}
          <span>{site?.name ?? "New tab"}</span>
        </div>
        <Anchor href="/admin" target="_blank" rel="noopener" size="sm" className="admin-link">
          Admin <VisuallyHidden>(opens in a new tab)</VisuallyHidden>
          <IconExternalLink size={14} aria-hidden />
        </Anchor>
      </div>

      <div className="toolbar" role="group" aria-label="Browser controls">
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label="Back"
          disabled={position === 0}
          onClick={() => void visit(pages, position - 1)}
        >
          <IconArrowLeft size={18} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label="Forward"
          disabled={position === pages.length - 1}
          onClick={() => void visit(pages, position + 1)}
        >
          <IconArrowRight size={18} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label="Reload"
          disabled={!site}
          onClick={() => void visit(pages, position)}
        >
          <IconReload size={18} />
        </ActionIcon>
        <TextInput
          className="address-bar"
          aria-label="Address"
          value={address}
          placeholder="New tab"
          readOnly
          radius="xl"
          leftSection={site ? <IconLock size={14} aria-hidden /> : <IconWorld size={14} aria-hidden />}
        />
        <Button
          className="assistant-button"
          variant={assistantOpen ? "light" : "filled"}
          leftSection={<IconSparkles size={16} aria-hidden />}
          aria-expanded={assistantOpen}
          aria-controls="assistant"
          onClick={onToggleAssistant}
        >
          Assistant
        </Button>
      </div>

      <div className="viewport">
        <VisuallyHidden role="status">{card && `Offer from your browser: ${card.title}`}</VisuallyHidden>
        {card && (
          <div className="offer-anchor">
            <OfferPopup key={card.shown_id} card={card} />
          </div>
        )}
        <main ref={pageArea} className="page" aria-label={site?.name ?? "New tab"} tabIndex={-1}>
          {site ? <SamplePage site={site} today={today} /> : <NewTabPage onOpen={open} />}
        </main>
      </div>
    </div>
  );
}
