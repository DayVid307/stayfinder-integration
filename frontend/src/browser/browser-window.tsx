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
import { OfferPopup } from "../sites/offer-popup";
import { SamplePage } from "../sites/sample-page";
import { homeAddress, siteAt } from "../sites/sample-sites";
import { SiteIcon } from "../sites/site-icon";
import { useSiteOffer } from "../sites/use-site-offer";
import { NewTabPage } from "./new-tab-page";

const NEW_TAB = ""; // the address of the new tab page

interface Props {
  userId: string;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
}

export function BrowserWindow({ userId, assistantOpen, onToggleAssistant }: Props) {
  const [today] = useState(() => new Date());
  const [addresses, setAddresses] = useState([NEW_TAB]); // the tab's history, oldest first
  const [position, setPosition] = useState(0); // where in the history the user is
  const { card, checkAddress, dismiss } = useSiteOffer(userId);
  const pageArea = useRef<HTMLElement>(null);

  const address = addresses[position] ?? NEW_TAB;
  const site = siteAt(address);

  /** Every way to change the page or load it again ends here. */
  function show(newAddresses: string[], newPosition: number): void {
    setAddresses(newAddresses);
    setPosition(newPosition);
    pageArea.current?.focus(); // the clicked button may disappear or become disabled
    pageArea.current?.scrollTo(0, 0);
    checkAddress(newAddresses[newPosition] ?? NEW_TAB);
  }

  /** Opening an address drops the pages that "forward" led to, as in a real browser. */
  function open(newAddress: string): void {
    if (newAddress === address) return; // the same search again
    show([...addresses.slice(0, position + 1), newAddress], position + 1);
  }

  function dismissOffer(): void {
    dismiss();
    pageArea.current?.focus(); // the clicked button disappears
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
          onClick={() => show(addresses, position - 1)}
        >
          <IconArrowLeft size={18} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label="Forward"
          disabled={position === addresses.length - 1}
          onClick={() => show(addresses, position + 1)}
        >
          <IconArrowRight size={18} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label="Reload"
          disabled={!site}
          onClick={() => show(addresses, position)}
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
            <OfferPopup key={card.shown_id} card={card} onDismiss={dismissOffer} />
          </div>
        )}
        <main ref={pageArea} className="page" aria-label={site?.name ?? "New tab"} tabIndex={-1}>
          {site ? (
            <SamplePage site={site} address={address} today={today} onNavigate={open} />
          ) : (
            <NewTabPage onOpen={(newSite) => open(homeAddress(newSite))} />
          )}
        </main>
      </div>
    </div>
  );
}
