import { Alert, Anchor, Button, Paper, Text, Title } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  describeProblem,
  getNotifications,
  getOverview,
  type Overview,
  resend,
  sendCustom,
  type SentNotification,
} from "./admin-api";
import { copyValues, NotificationForm, STARTING_FORM, toNotification } from "./notification-form";
import { OurData } from "./our-data";
import { readResult, SentNotifications } from "./sent-notifications";
import type { Kind } from "./table-parts";

/** Either data or a problem, so old data never looks current. null before the first answer. */
type Loaded<Data> = { data: Data } | { problem: string } | null;

interface Message {
  text: string;
  kind?: Kind;
}

export function AdminPage() {
  const [overview, setOverview] = useState<Loaded<Overview>>(null);
  const [notifications, setNotifications] = useState<Loaded<SentNotification[]>>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [form, setForm] = useState(STARTING_FORM);
  const [busy, setBusy] = useState(false); // disables the buttons
  const working = useRef(false); // the same, but never out of date inside the tab listener below
  const amountInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // The reviewer books in another tab. Show the new booking when they come back.
    function loadWhenShown(): void {
      if (!document.hidden) void whileBusy(loadAll);
    }
    void whileBusy(loadAll);
    document.addEventListener("visibilitychange", loadWhenShown);
    return () => document.removeEventListener("visibilitychange", loadWhenShown);
  }, []);

  /** Runs one thing at a time, so an older answer can't replace a newer one. */
  async function whileBusy(work: () => Promise<void>): Promise<void> {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  /** Two separate requests: our data must show even when StayFinder can't be reached. */
  async function loadAll(): Promise<void> {
    await Promise.all([load(getOverview, setOverview), load(getNotifications, setNotifications)]);
  }

  /** Sends a notification, says what happened, and loads the data it may have changed. */
  function send(request: () => Promise<SentNotification>): void {
    void whileBusy(async () => {
      setMessage({ text: "Sending…" });
      try {
        const entry = await request();
        const { kind, summary, reason } = readResult(entry);
        setMessage({ kind, text: `Notification #${entry.id}. ${summary}${reason ? `: ${reason}` : ""}` });
      } catch (error) {
        setMessage({ kind: "bad", text: describeProblem(error) });
      }
      await loadAll();
    });
  }

  function copyToForm(entry: SentNotification): void {
    // Updates the page at once, because the new amount must be in the box before it is selected.
    flushSync(() => setForm(copyValues(form, entry)));
    amountInput.current?.focus();
    amountInput.current?.select(); // typing replaces it: another amount for the same order is the usual test
    setMessage({ text: `Copied #${entry.id}. Change a value and send it.` });
  }

  return (
    <>
      <header className="header">
        <div className="header-row">
          <Title order={1} size="h2">
            Admin
          </Title>
          <Anchor href="/">Chat</Anchor>
          <Button className="refresh" variant="light" disabled={busy} onClick={() => void whileBusy(loadAll)}>
            Refresh
          </Button>
        </div>
        {/* Always on the page, so screen readers notice when the text changes. */}
        <div role="status" className={`message ${message?.kind ?? ""}`}>
          {message?.text}
        </div>
      </header>

      <main className="content">
        {overview === null && <Text>Loading…</Text>}
        {overview && "problem" in overview && <Alert color="red">{overview.problem}</Alert>}
        {overview && "data" in overview && <OurData overview={overview.data} />}

        <Paper component="section" withBorder className="section" aria-label="StayFinder controls">
          <Title order={2}>StayFinder controls</Title>
          <Text size="sm" className="muted">
            For testing only. A real partner would not offer these.
          </Text>

          <Title order={3}>Send a notification</Title>
          <NotificationForm
            form={form}
            busy={busy}
            amountInput={amountInput}
            onChange={setForm}
            onSend={() => send(() => sendCustom(toNotification(form)))}
          />

          <Title order={3}>Sent notifications</Title>
          <Text size="sm" className="muted">
            Every attempt, newest first. "Copy to form" lets you change a value before sending.
          </Text>
          {notifications === null && <Text>Loading…</Text>}
          {notifications && "problem" in notifications && <Alert color="red">{notifications.problem}</Alert>}
          {notifications && "data" in notifications && (
            <SentNotifications
              entries={notifications.data}
              busy={busy}
              onResend={(entry) => send(() => resend(entry.id))}
              onCopy={copyToForm}
            />
          )}
        </Paper>
      </main>
    </>
  );
}

/** Shows either the answer or the problem. It never throws. */
async function load<Data>(request: () => Promise<Data>, show: (loaded: Loaded<Data>) => void): Promise<void> {
  try {
    show({ data: await request() });
  } catch (error) {
    console.error(error);
    show({ problem: describeProblem(error) });
  }
}
