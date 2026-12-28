import { Button, CloseButton, Group, Popover, Text } from "@mantine/core";
import { IconTag } from "@tabler/icons-react";
import { useState } from "react";
import type { Card } from "../shared/api";
import { OfferCard } from "../shared/offer-card";

/**
 * A small popup that opens into the offer card. The backend already counted the offer as
 * shown when it returned the card, so opening and closing it sends nothing.
 */
export function OfferPopup({ card }: { card: Card }) {
  const [opened, setOpened] = useState(false);
  return (
    <Popover
      opened={opened}
      onChange={setOpened} // the Escape key
      closeOnClickOutside={false} // the user may come back from the partner to correct a detail
      keepMounted // keeps typed details while closed
      returnFocus
      withinPortal={false} // next to the popup in the tab order
      position="bottom-end"
      middlewares={{ flip: false, shift: true, size: { padding: 8 } }} // scrolls if the window is short
      transitionProps={{ duration: 0 }} // open at once
      width={320}
      shadow="lg"
    >
      <Popover.Target>
        <Button
          className="offer-popup"
          leftSection={<IconTag size={18} aria-hidden />}
          onClick={() => setOpened(!opened)}
        >
          <span>
            <small>Offer from your browser</small>
            {card.title}
          </span>
        </Button>
      </Popover.Target>
      <Popover.Dropdown className="offer-dropdown">
        <Group justify="space-between" mb="xs">
          <Text size="sm">Offer from your browser</Text>
          <CloseButton aria-label="Close offer" onClick={() => setOpened(false)} />
        </Group>
        <OfferCard card={card} />
      </Popover.Dropdown>
    </Popover>
  );
}
