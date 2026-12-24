import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptsOnlineBookings,
  allowsAvailabilitySearch,
  pausesCalendarSync,
  WEBSITE_MODES,
} from "../src/lib/operating-mode";
import {
  isExpiredCheckout,
  isPendingCheckoutActive,
  PENDING_CHECKOUT_TTL_MS,
} from "../src/lib/checkout-holds";

test("operating modes separate guest booking, date search and calendar sync", () => {
  assert.deepEqual(
    WEBSITE_MODES.map(mode => ({
      booking: acceptsOnlineBookings(mode),
      search: allowsAvailabilitySearch(mode),
      syncPaused: pausesCalendarSync(mode),
    })),
    [
      { booking: true, search: true, syncPaused: false },
      { booking: false, search: true, syncPaused: false },
      { booking: false, search: false, syncPaused: true },
    ],
  );
});

test("checkout holds expire at the same boundary used to stop inventory blocking", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  const cutoff = new Date(now.getTime() - PENDING_CHECKOUT_TTL_MS);
  assert.equal(isPendingCheckoutActive(cutoff, now), true);
  assert.equal(isPendingCheckoutActive(new Date(cutoff.getTime() + 1), now), true);
  assert.equal(isPendingCheckoutActive(new Date(cutoff.getTime() - 1), now), false);
  assert.equal(isExpiredCheckout("PENDING", cutoff, now), false);
  assert.equal(isExpiredCheckout("PENDING", new Date(cutoff.getTime() - 1), now), true);
  assert.equal(isExpiredCheckout("FAILED", new Date(now.getTime() - 1000), now), true);
  assert.equal(isExpiredCheckout("PAID", new Date(now.getTime() - 1000), now), false);
});
