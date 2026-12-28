import { Button, Table } from "@mantine/core";
import type { SentNotification } from "./admin-api";
import { type Kind, Tag, Time, WideTable } from "./table-parts";

const NAMES = ["subid", "order_id", "amount", "currency", "sig"] as const;

interface Props {
  entries: SentNotification[];
  busy: boolean;
  onResend: (entry: SentNotification) => void;
  onCopy: (entry: SentNotification) => void;
}

/** Every attempt by StayFinder to send a notification. */
export function SentNotifications({ entries, busy, onResend, onCopy }: Props) {
  return (
    <WideTable
      label="Sent notifications table"
      headings={["Attempt", "Result", "Values", "Actions"]}
      emptyText="Nothing sent yet"
      maxHeight="32rem"
      rows={entries.map((entry) => {
        const { kind, summary, reason } = readResult(entry);
        return (
          <Table.Tr key={entry.id}>
            <Table.Td>
              <strong>#{entry.id}</strong>
              <Time value={entry.created_at} />
              {entry.resend_of !== null && <div>Re-send of #{entry.resend_of}</div>}
            </Table.Td>
            <Table.Td>
              <Tag kind={kind}>{summary}</Tag>
              <div>{reason}</div>
            </Table.Td>
            <Table.Td>
              {NAMES.map((name) => (
                <div key={name}>{`${name}: ${describeValue(entry[name])}`}</div>
              ))}
            </Table.Td>
            <Table.Td>
              <div className="actions">
                <Button
                  size="compact-sm"
                  variant="light"
                  disabled={busy}
                  aria-label={`Re-send #${entry.id}`}
                  onClick={() => onResend(entry)}
                >
                  Re-send
                </Button>
                <Button
                  size="compact-sm"
                  variant="default"
                  disabled={busy}
                  aria-label={`Copy to form #${entry.id}`}
                  onClick={() => onCopy(entry)}
                >
                  Copy to form
                </Button>
              </div>
            </Table.Td>
          </Table.Tr>
        );
      })}
    />
  );
}

/** What happened to a notification: a short summary, and the reason if it wasn't accepted. */
export function readResult(entry: SentNotification): { kind: Kind; summary: string; reason?: string } {
  const { status_code, response_body, error } = entry;
  if (error !== null) return { kind: "bad", summary: "No answer", reason: error };
  if (status_code === null) return { kind: "warn", summary: "No result yet" };
  if (status_code === 200) return { kind: "good", summary: "Accepted (200)" };
  return { kind: "bad", summary: `Refused (${status_code})`, reason: response_body || "no reason given" };
}

function describeValue(value: string | null): string {
  if (value === null) return "(left out)";
  return value === "" ? "(empty)" : value;
}
