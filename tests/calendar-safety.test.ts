import assert from "node:assert/strict";
import { test } from "node:test";
import { feedsReady, MAX_FEED_AGE_MS } from "../src/lib/calendar-health";
import { calendarEntries } from "../src/lib/owner-calendar";
import { parseDateKey } from "../src/lib/utils";

test("required calendar feeds must be recent, successful and free of unresolved warnings", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  const healthy = { lastSyncedAt: new Date(now.getTime() - 1000), lastError: null };
  assert.equal(feedsReady([healthy], now), true);
  assert.equal(feedsReady([], now), true); // No configured external channels.
  for (const unhealthy of [
    { ...healthy, lastSyncedAt: null },
    { ...healthy, lastSyncedAt: new Date(now.getTime() - MAX_FEED_AGE_MS) },
    { ...healthy, lastSyncedAt: new Date(now.getTime() + 1000) },
    { ...healthy, lastError: "HTTP 500" },
    { ...healthy, lastError: "Retained missing event for owner review" },
    { ...healthy, lastError: "Independent reservations overlap" },
  ]) assert.equal(feedsReady([healthy, unhealthy], now), false);
});

test("owner calendar retains every independent overlap and respects exclusive checkout", () => {
  const days = ["2027-01-01", "2027-01-02", "2027-01-03"];
  const base = { id: "mmt", source: "ICAL_MMT", bookingNumber: "OTA-1", guestName: "Guest", notes: null,
    totalAmount: 0, invoiceIssuedAt: null, paymentStatus: "PAID",
    checkIn: parseDateKey(days[0])!, checkOut: parseDateKey(days[2])! };
  const bookings = [base, { ...base, id: "owner", source: "MANUAL", bookingNumber: "BLK-1" }];
  const result = calendarEntries(days, bookings);
  assert.deepEqual(result[days[0]].map(entry => entry.bookingId), ["mmt", "owner"]);
  assert.equal(result[days[1]].length, 2);
  assert.equal(result[days[2]].length, 0);
  assert.equal(result[days[0]][1].status, "blocked");
  const afterCancellation = calendarEntries(days, bookings.filter(booking => booking.id !== "mmt"));
  assert.equal(afterCancellation[days[0]][0].bookingId, "owner");
  assert.equal(afterCancellation[days[0]].length, 1);
});
