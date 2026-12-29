import { ActionIcon, Button, Group, Popover, Text } from "@mantine/core";
import { IconMinus, IconTag, IconX } from "@tabler/icons-react";
import { useState } from "react";
import type { Card } from "../shared/api";
import { OfferCard } from "../shared/offer-card";

interface Props {
  card: Card;
  onDismiss: () => void;
}

/**
 * A small popup that opens into the offer card. The backend already counted the offer as
 * shown when it returned the card, so opening and closing it sends nothing. Closing the card
 * shrinks it back to the popup. Only the popup's own X removes the offer.
 */
export function OfferPopup({ card, onDismiss }: Props) {
  const [opened, setOpened] = useState(false);
  return (
    <div className="offer-popup">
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
            className="offer-open"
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
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label="Close card"
              onClick={() => setOpened(false)}
            >
              <IconMinus size={18} aria-hidden />
            </ActionIcon>
          </Group>
          <OfferCard card={card} />
        </Popover.Dropdown>
      </Popover>
      <ActionIcon className="offer-dismiss" aria-label="Dismiss offer" onClick={onDismiss}>
        <IconX size={18} aria-hidden />
      </ActionIcon>
    </div>
  );
}
