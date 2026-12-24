# Vision: implementation and verification

The supplied vision includes architectural proposals, illustrative UI values, a reusable prompt and 152 proposed acceptance scenarios. These are requirements and planning material, not evidence of existing features or executed tests.

## Delivered in this working tree

- Previous phase: conservative missing-event retention, channel-specific exports, read-only export requests, dual-credential lookup, safe application builds and preservation of inactive rooms during seed updates.
- Calendar health: configured feeds must have a successful sync less than 15 minutes old and no unresolved `lastError`. Search, daily calendar, room occupancy and checkout reject unsafe data. Checkout rechecks health inside the room-lock transaction before creating holds. A failed refresh does not become a false availability result.
- Owner calendar: changing month reloads automatically; obsolete responses cannot replace a newer selection. Every independent room-night entry is retained. Conflict cells open a dialog listing all reservations, with cancellation scoped to a selected local reservation (or its existing group). OTA entries are read-only through the admin update API and invoice attachment path.
- Invoice attachment: direct reservation guest name, phone, email and count are preserved. Immutable invoice records and separate financial states are still future work.
- Public experience: supplied valley photo as hero; all five supplied photos in the property gallery; accessible mobile navigation; rooms, amenities, gallery, experiences, location and contact anchors; enquiry links and retry feedback; dates and guest count carried into room details. The bedroom photo is not assigned to a particular room without confirmed mapping.
- Owner operating modes: Live, Enquiry only and Showcase are persisted and enforced by booking, availability, calendar-export and inbound-sync routes. Showcase preserves outbound iCalendar snapshots; returning to Live first reconciles configured feeds and refuses to resume if any feed is stale or has unresolved warnings. Active payment checkouts must finish before Showcase can pause synchronization.
- Calendar activity: the OTA sync panel shows actual upcoming room-night block/unblock changes from website bookings, owner actions and explicit OTA sync/cancellation events. It does not log unchanged polling cycles or guest details. Past stay dates are deleted during the daily sync and whenever the owner opens the activity log.
- Removed homepage claims of guaranteed protection from double bookings and universally lower OTA prices. Actual payment percentage is described as configurable, including full payment.

## Assumptions and operational consequences

All configured feeds for selected active rooms are treated as required. A property with no feeds configured remains eligible for local direct bookings; the app cannot detect missing OTA configuration. Unresolved warnings intentionally stop new checkout even after a recent successful pull. An owner should verify the originating reservation and resolve its cause, then synchronize again. Do not clear warnings without verifying the underlying blocks.

Fifteen minutes is the feed freshness threshold, not a transactional OTA guarantee. External updates can still arrive between polls. Guest-triggered synchronization remains until reliable background scheduling exists. The default mode is Live; owners must select Enquiry only or Showcase when pausing service. Per owner direction, outgoing feeds contain only confirmed direct bookings made on this website. Imported OTA reservations block local availability but are not propagated to other OTAs; owners must manage cross-OTA inventory at its source. Removing prior events from an iCalendar feed may be interpreted as releasing dates, so reconcile existing provider calendars before enabling this policy. An exported feed is not proof that the OTA fetched or applied it.

The photos are copied without modifying their visual content. Next Image serves responsive versions; Sharp is installed and locked as its native optimizer. The originals total approximately 125 MiB; check hosting asset limits and cold image optimization performance before deployment.

## Verification

All 14 automated Node tests passed, including operating-mode policy, upcoming-only log retention, channel-specific export exclusions, checkout expiry boundaries and inbound-sync pausing in Showcase. Next lint and the production build passed, including type checking. Public desktop preview captured in `verification/desktop.png` with the supplied hero rendered successfully; the optimized 1920px hero returned 210,226 bytes.

Chrome device emulation at 390 x 844 passed: document width equals viewport width, the mobile menu opens and closes, and room links preserve selected dates and guest count after using homepage navigation. The first browser check exposed navigation dropping the search; the correction passed the repeated check against the final build. See `verification/mobile.png`, `verification/browser-results.json` and `verification/check-preview.cjs`. HTTP smoke checks returned 400 for phone-only lookup and 401 for an unauthenticated owner edit.

No database credentials were present in the workspace. Local public preview uses fallback catalog/settings and empty reviews. The new authenticated owner control has not been browser-tested. PostgreSQL concurrency, real payment/refund flow or external OTA propagation has not been verified. Build and mocked tests do not establish these behaviors.

## Remaining work and release gate

Explicit publication consent; feed-owned identities and migration/backfill; distributed sync leases; immutable invoices; payment/refund idempotency and durable recovery; PostgreSQL integration tests; authenticated browser tests; actual MakeMyTrip/Goibibo incident evidence.

This working tree adds a `WebsiteMode` enum, per-channel `IcalSnapshot` rows and upcoming-date `CalendarOperationLog` records. The owner applied the additive Supabase schema and shared verification showing the required enums, columns/defaults, composite key, cascade foreign keys and indexes. Production deployment is pending the final push and Vercel verification. The owner approved a monitored live release despite the absence of a separate staging OTA-consumption test; actual provider propagation, PostgreSQL concurrency, payment/refund callbacks and authenticated owner journeys remain unverified. See `stabilization.md` for the monitoring limits and recovery plan.
