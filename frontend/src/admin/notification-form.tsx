/** The form for sending a notification with any values. Nothing typed is trimmed or checked. */

import { Button, Checkbox, NativeSelect, Text, TextInput } from "@mantine/core";
import type { FormEvent, Ref } from "react";
import type { CustomNotification, NotificationValues } from "./admin-api";

const NAMES = ["subid", "order_id", "amount", "currency"] as const;

/** The text is kept while the value is left out, so unticking "Leave out" brings it back. */
interface Field {
  text: string;
  leftOut: boolean;
}

export interface FormState {
  fields: Record<(typeof NAMES)[number], Field>;
  signature: "correct" | "typed" | "left-out";
  typedSignature: string;
}

/** An unlinked booking with a correct signature. */
export const STARTING_FORM: FormState = {
  fields: {
    subid: { text: "unknown-click", leftOut: false },
    order_id: { text: "TEST-1", leftOut: false },
    amount: { text: "412.50", leftOut: false },
    currency: { text: "EUR", leftOut: false },
  },
  signature: "correct",
  typedSignature: "wrong-signature",
};

/** Copies the values of a sent notification, ready to change one and send it correctly signed. */
export function copyValues(form: FormState, values: NotificationValues): FormState {
  const copy = (value: string | null): Field => ({ text: value ?? "", leftOut: value === null });
  return {
    ...form,
    fields: {
      subid: copy(values.subid),
      order_id: copy(values.order_id),
      amount: copy(values.amount),
      currency: copy(values.currency),
    },
    signature: "correct",
  };
}

export function toNotification({ fields, signature, typedSignature }: FormState): CustomNotification {
  const read = ({ text, leftOut }: Field) => (leftOut ? null : text);
  const values: CustomNotification = {
    subid: read(fields.subid),
    order_id: read(fields.order_id),
    amount: read(fields.amount),
    currency: read(fields.currency),
  };
  if (signature === "typed") values.sig = typedSignature;
  if (signature === "left-out") values.sig = null;
  return values; // for "correct" there is no `sig`, so StayFinder computes it
}

interface Props {
  form: FormState;
  busy: boolean;
  amountInput: Ref<HTMLInputElement>;
  onChange: (form: FormState) => void;
  onSend: () => void;
}

export function NotificationForm({ form, busy, amountInput, onChange, onSend }: Props) {
  function changeField(name: (typeof NAMES)[number], change: Partial<Field>): void {
    onChange({ ...form, fields: { ...form.fields, [name]: { ...form.fields[name], ...change } } });
  }

  function submit(event: FormEvent): void {
    event.preventDefault(); // the browser would reload the page
    onSend();
  }

  return (
    <form className="notification-form" autoComplete="off" onSubmit={submit}>
      {NAMES.map((name) => (
        <div key={name} className="field">
          <TextInput
            ref={name === "amount" ? amountInput : undefined}
            label={name}
            value={form.fields[name].text}
            disabled={form.fields[name].leftOut}
            onChange={(event) => changeField(name, { text: event.currentTarget.value })}
          />
          <Checkbox
            label="Leave out"
            aria-label={`Leave out ${name}`}
            checked={form.fields[name].leftOut}
            onChange={(event) => changeField(name, { leftOut: event.currentTarget.checked })}
          />
        </div>
      ))}
      <NativeSelect
        label="Signature"
        value={form.signature}
        onChange={(event) => onChange({ ...form, signature: event.currentTarget.value as FormState["signature"] })}
        data={[
          { value: "correct", label: "Correct" },
          { value: "typed", label: "Typed by hand" },
          { value: "left-out", label: "Left out" },
        ]}
      />
      {form.signature === "typed" && (
        <TextInput
          label="Signature to send"
          value={form.typedSignature}
          onChange={(event) => onChange({ ...form, typedSignature: event.currentTarget.value })}
        />
      )}
      <div className="send">
        <Button type="submit" disabled={busy}>
          Send
        </Button>
        <Text size="sm" className="muted">
          Values are sent exactly as typed. An empty box is sent as an empty value.
        </Text>
      </div>
    </form>
  );
}
