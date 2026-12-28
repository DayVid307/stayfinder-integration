/** Our own data: performance, bookings and clicks. React inserts every value as text, never as HTML. */

import { Code, Paper, Table, Text, Title } from "@mantine/core";
import { Fragment } from "react";
import type { Booking, Click, Details, Offer, Overview, Performance } from "./admin-api";
import { Tag, Time, WideTable } from "./table-parts";

export function OurData({ overview }: { overview: Overview }) {
  const { performance, bookings, clicks } = overview;
  return (
    <>
      <Paper component="section" withBorder className="section" aria-label="Performance">
        <Title order={2}>Performance</Title>
        <WideTable
          label="Performance table"
          headings={["Where", "Offers shown", "Offers clicked", "Bookings", "Click rate", "Booking rate"]}
          rows={[
            <PerformanceRow key="chat" name="Chat" numbers={performance.chat} />,
            <PerformanceRow key="site" name="Websites" numbers={performance.site} />,
          ]}
        />
        <Text size="sm" className="muted">
          Click rate: offers clicked out of offers shown. Booking rate: clicked offers that led to at least one
          booking.
        </Text>
        <Text>
          Bookings not linked to a click: <strong>{performance.unlinked_bookings}</strong>
        </Text>
      </Paper>

      <Paper component="section" withBorder className="section" aria-label="Bookings">
        <Title order={2}>Bookings</Title>
        <Text size="sm" className="muted">
          Each row leads from the booking to its click and the offer that was shown.
        </Text>
        <Text>
          Total: {bookings.total}. Received more than once: {bookings.repeated}. With a conflict:{" "}
          {bookings.conflicts}.{newestOnly(bookings.rows.length, bookings.total)}
        </Text>
        <WideTable
          label="Bookings table"
          headings={["Booking", "Notes", "Click", "Offer shown"]}
          emptyText="No bookings yet"
          rows={bookings.rows.map((booking) => (
            <BookingRow key={booking.id} booking={booking} />
          ))}
        />
      </Paper>

      <Paper component="section" withBorder className="section" aria-label="Clicks">
        <Title order={2}>Clicks</Title>
        <Text>
          Total: {clicks.total}.{newestOnly(clicks.rows.length, clicks.total)}
        </Text>
        <WideTable
          label="Clicks table"
          headings={["Click", "Offer shown", "Bookings"]}
          emptyText="No clicks yet"
          rows={clicks.rows.map((click) => (
            <Table.Tr key={click.id}>
              <Table.Td>
                <ClickDetails click={click} />
              </Table.Td>
              <Table.Td>
                <OfferDetails offer={click.offer} />
              </Table.Td>
              <Table.Td>{click.bookings}</Table.Td>
            </Table.Tr>
          ))}
        />
      </Paper>
    </>
  );
}

function newestOnly(shown: number, total: number): string {
  return shown < total ? ` Showing the newest ${shown}.` : "";
}

function PerformanceRow({ name, numbers }: { name: string; numbers: Performance }) {
  return (
    <Table.Tr>
      <Table.Th scope="row">{name}</Table.Th>
      <Table.Td>{numbers.shown}</Table.Td>
      <Table.Td>{numbers.clicked}</Table.Td>
      <Table.Td>{numbers.bookings}</Table.Td>
      <Table.Td>{formatRate(numbers.click_rate)}</Table.Td>
      <Table.Td>{formatRate(numbers.booking_rate)}</Table.Td>
    </Table.Tr>
  );
}

function formatRate(rate: number | null): string {
  if (rate === null) return "–";
  return rate.toLocaleString("en", { style: "percent", maximumFractionDigits: 1 });
}

function BookingRow({ booking }: { booking: Booking }) {
  const { click } = booking;
  return (
    <Table.Tr>
      <Table.Td>
        <strong>{booking.order_id}</strong>
        <div>
          {booking.amount} {booking.currency}
        </div>
        <div className="muted">{booking.partner}</div>
        <Time value={booking.received_at} />
      </Table.Td>
      <Table.Td>
        <BookingNotes booking={booking} />
      </Table.Td>
      <Table.Td>{click ? <ClickDetails click={click} /> : `No click has the ID "${booking.subid}"`}</Table.Td>
      <Table.Td>{click ? <OfferDetails offer={click.offer} /> : "–"}</Table.Td>
    </Table.Tr>
  );
}

function BookingNotes({ booking }: { booking: Booking }) {
  const conflict = booking.last_conflict;
  const names = ["subid", "amount", "currency"] as const;
  return (
    <div className="notes">
      {booking.click ? <Tag kind="good">Linked</Tag> : <Tag kind="warn">Not linked</Tag>}
      {booking.times_received > 1 && <Tag kind="warn">{`Received ${booking.times_received} times`}</Tag>}
      {conflict && (
        <>
          <Tag kind="bad">Conflict</Tag>
          {names
            .filter((name) => conflict[name] !== booking[name])
            .map((name) => (
              <div key={name}>{`Later received ${name} "${conflict[name]}", kept "${booking[name]}"`}</div>
            ))}
          <Time value={conflict.received_at} />
        </>
      )}
    </div>
  );
}

function ClickDetails({ click }: { click: Click }) {
  return (
    <>
      <Code>{click.id}</Code>
      <DetailList details={click.details} />
      <Time value={click.created_at} />
    </>
  );
}

function OfferDetails({ offer }: { offer: Offer }) {
  const place = offer.surface === "chat" ? "Chat" : `Website ${offer.vendor_domain}`;
  return (
    <>
      <div>{`${place}, ${offer.offer_id}`}</div>
      <Code>{offer.shown_id}</Code>
      <div>User {offer.user_id}</div>
      <DetailList details={offer.details} />
      <Time value={offer.created_at} />
    </>
  );
}

function DetailList({ details }: { details: Details }) {
  const pairs = Object.entries(details);
  if (pairs.length === 0) return <div>No details</div>;
  return (
    <div>
      {pairs.map(([name, value]) => (
        <Fragment key={name}>
          <span className="pair">{`${name}: ${value}`}</span>{" "}
          {/* The space matters when copying. */}
        </Fragment>
      ))}
    </div>
  );
}
