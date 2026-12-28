import { Button, Paper, Stack, Text, TextInput, Title } from "@mantine/core";
import { useState } from "react";
import type { Card, CardDetail } from "./api";

/** A detail as currently typed. `valid` is the browser's own check of the input's type. */
interface Field extends CardDetail {
  value: string;
  valid: boolean;
}

/** An offer with one input per detail, and a link that works once the details are filled. */
export function OfferCard({ card }: { card: Card }) {
  const [fields, setFields] = useState<Field[]>(() =>
    card.details.map((detail) => ({ ...detail, value: detail.value ?? "", valid: true })),
  );
  const ready = fields.every(isFilledCorrectly);

  function update(name: string, input: HTMLInputElement): void {
    const typed = { value: input.value, valid: input.validity.valid };
    setFields((current) => current.map((field) => (field.name === name ? { ...field, ...typed } : field)));
  }

  return (
    <Paper component="section" aria-label={card.title} className="offer-card" withBorder p="md">
      <Stack gap="sm">
        <Title order={3} size="h4">
          {card.title}
        </Title>
        {card.details.map((detail) => (
          <TextInput
            key={detail.name}
            name={detail.name}
            label={detail.label}
            type={detail.type}
            required={detail.required}
            defaultValue={detail.value ?? ""}
            // Not onChange: React skips it for half-typed numbers, whose value stays empty.
            onInput={(event) => update(detail.name, event.currentTarget)}
          />
        ))}
        <Button
          component="a"
          role="link" // without an address, a screen reader wouldn't call it a link
          href={ready ? clickAddress(card.shown_id, fields) : undefined}
          target="_blank"
          rel="noopener"
          aria-disabled={!ready}
          data-disabled={!ready || undefined} // Mantine's disabled look
        >
          {card.button}
        </Button>
        {!ready && <Text size="sm">Some details are missing or not valid.</Text>}
      </Stack>
    </Paper>
  );
}

/**
 * Checks only what the browser knows from the input's type. The partner's own rules, such as
 * how two dates relate, are checked by the server when the link is opened.
 */
function isFilledCorrectly({ required, value, valid }: Field): boolean {
  return valid && !(required && value.trim() === "");
}

function clickAddress(shownId: string, fields: Field[]): string {
  const query = new URLSearchParams();
  for (const { name, value } of fields) {
    if (value.trim()) query.set(name, value.trim());
  }
  return `/go/${encodeURIComponent(shownId)}?${query}`;
}
