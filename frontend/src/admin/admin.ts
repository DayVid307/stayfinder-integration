import {
  describeProblem,
  getNotifications,
  getOverview,
  resend,
  sendCustom,
  type SentNotification,
} from "./admin-api";
import { fillForm, readForm, updateForm } from "./admin-form";
import { describeResult, notificationRows } from "./admin-notifications";
import { bookingRows, bookingsSummary, clickRows, clicksSummary, performanceRows } from "./admin-view";

const form = find<HTMLFormElement>("#custom");
const status = find("#status");
let busy = false;

form.addEventListener("change", () => updateForm(form));
form.addEventListener("submit", (event) => {
  event.preventDefault();
  void send(() => sendCustom(readForm(form)));
});
find("#refresh").addEventListener("click", () => void whileBusy(loadAll));
// The reviewer books in another tab. Show the new booking when they come back.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void whileBusy(loadAll);
});
updateForm(form);
void whileBusy(loadAll);

/** Runs one thing at a time, so an older answer can't replace a newer one. */
async function whileBusy(work: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  updateButtons();
  try {
    await work();
  } finally {
    busy = false;
    updateButtons();
  }
}

function updateButtons(): void {
  for (const button of document.querySelectorAll("button")) button.disabled = busy;
}

/** Sends a notification, says what happened, and loads the data it may have changed. */
function send(request: () => Promise<SentNotification>): Promise<void> {
  return whileBusy(async () => {
    status.textContent = "Sending…";
    try {
      const entry = await request();
      status.textContent = `Notification #${entry.id}. ${describeResult(entry)}`;
    } catch (error) {
      status.textContent = describeProblem(error);
    }
    await loadAll();
  });
}

/** Two separate requests: our data must show even when StayFinder can't be reached. */
async function loadAll(): Promise<void> {
  await Promise.all([
    loadSection("#overview", "#overview-problem", loadOverview),
    loadSection("#sent", "#notifications-problem", loadNotifications),
  ]);
}

/** Shows either the section or its problem, so old data never looks current. */
async function loadSection(section: string, problem: string, load: () => Promise<void>): Promise<void> {
  let message = "";
  try {
    await load();
  } catch (error) {
    console.error(error);
    message = describeProblem(error);
  }
  find(problem).textContent = message;
  find(problem).hidden = message === "";
  find(section).hidden = message !== "";
}

async function loadOverview(): Promise<void> {
  const { performance, bookings, clicks } = await getOverview();
  find("#performance").replaceChildren(...performanceRows(performance));
  find("#unlinked").textContent = String(performance.unlinked_bookings);
  find("#bookings-summary").textContent = bookingsSummary(bookings);
  find("#bookings").replaceChildren(...bookingRows(bookings.rows));
  find("#clicks-summary").textContent = clicksSummary(clicks);
  find("#clicks").replaceChildren(...clickRows(clicks.rows));
}

async function loadNotifications(): Promise<void> {
  const entries = await getNotifications();
  const sendAgain = (entry: SentNotification) => void send(() => resend(entry.id));
  find("#notifications").replaceChildren(...notificationRows(entries, sendAgain, copyToForm));
  updateButtons(); // the new buttons, too, must wait until everything has loaded
}

function copyToForm(entry: SentNotification): void {
  fillForm(form, entry);
  status.textContent = `Copied #${entry.id}. Change a value and send it.`;
  const amount = find<HTMLInputElement>("#amount");
  amount.focus();
  amount.select(); // typing replaces it: another amount for the same order is the usual test
}

function find<Found extends HTMLElement = HTMLElement>(selector: string): Found {
  const found = document.querySelector<Found>(selector);
  if (!found) throw new Error(`The page has no ${selector}`);
  return found;
}
