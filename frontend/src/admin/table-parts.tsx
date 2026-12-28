import { Badge, Table } from "@mantine/core";
import type { ReactElement } from "react";

export type Kind = "good" | "warn" | "bad";

export function Tag({ kind, children }: { kind: Kind; children: string }) {
  return (
    <Badge className={`tag ${kind}`} size="lg" radius="sm" tt="none">
      {children}
    </Badge>
  );
}

interface WideTableProps {
  label: string;
  headings: string[];
  rows: ReactElement[];
  emptyText?: string;
  maxHeight?: string;
}

/** A table that scrolls inside its own box. The label and tabIndex let the keyboard scroll it too. */
export function WideTable({ label, headings, rows, emptyText, maxHeight }: WideTableProps) {
  return (
    <Table.ScrollContainer
      type="native"
      minWidth={680}
      maxHeight={maxHeight}
      role="region"
      aria-label={label}
      tabIndex={0}
    >
      <Table stickyHeader verticalSpacing="sm">
        <Table.Thead>
          <Table.Tr>
            {headings.map((heading) => (
              <Table.Th key={heading}>{heading}</Table.Th>
            ))}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {rows}
          {rows.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={headings.length}>{emptyText}</Table.Td>
            </Table.Tr>
          )}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

/** "2026-12-28T10:15:00.000000Z" becomes "2026-12-28 10:15:00 UTC". */
export function Time({ value }: { value: string }) {
  return <div className="muted time">{value.slice(0, 19).replace("T", " ")} UTC</div>;
}
