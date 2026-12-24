# Vision: implementation and verification

The supplied vision includes architectural proposals, illustrative UI values, a reusable prompt and 152 proposed acceptance scenarios. These are requirements and planning material, not evidence of existing features or executed tests.

## Delivered in this working tree

- Previous phase: conservative missing-event retention, direct-only exports, read-only export requests, dual-credential lookup, safe application builds and preservation of inactive rooms during seed updates.
- Calendar health: configured feeds must have a successful sync less than 15 minutes old and no unresolved `lastError`. Search, daily calendar, room occupancy and checkout reject unsafe data. Checkout rechecks health inside the room-lock transaction before creating holds. A failed refresh does not become a false availability result.
- Owner calendar: changing month reloads automatically; obsolete responses cannot replace a newer selection. Every independent room-night entry is retained. Conflict cells open a dialog listing all reservations, with cancellation scoped to a selected local reservation (or its existing group). OTA entries are read-only through the admin update API and invoice attachment path.
- Invoice attachment: direct reservation guest name, phone, email and count are preserved. Immutable invoice records and separate financial states are still future work.
- Public experience: supplied valley photo as hero; all five supplied photos in the property gallery; accessible mobile navigation; rooms, amenities, gallery, experiences, location and contact anchors; enquiry links and retry feedback; dates and guest count carried into room details. The bedroom photo is not assigned to a particular room without confirmed mapping.
- Removed homepage claims of guaranteed protection from double bookings and universally lower OTA prices. Actual payment percentage is described as configurable, including full payment.

## Assumptions and operational consequences

All configured feeds for selected active rooms are treated as required. A property with no feeds configured remains eligible for local direct bookings; the app cannot detect missing OTA configuration. Unresolved warnings intentionally stop new checkout even after a recent successful pull. An owner should verify the originating reservation and resolve its cause, then synchronize again. Do not clear warnings without verifying the underlying blocks.

Fifteen minutes is the proposed threshold in the vision, not a transactional OTA guarantee. External updates can still arrive between polls. Guest-triggered synchronization remains until reliable background scheduling exists. Modes are not yet implemented; the website has not automatically been switched to enquiry-only or showcase.

The photos are copied without modifying their visual content. Next Image serves responsive versions; Sharp is installed and locked as its native optimizer. The originals total approximately 125 MiB; check hosting asset limits and cold image optimization performance before deployment.

## Verification

All 10 automated Node tests passed, including calendar freshness/warning rejection, all-source export exclusion, independent overlaps and exclusive checkout dates. Next lint and final production build passed, including type checking. Public desktop preview captured in `verification/desktop.png` with the supplied hero rendered successfully; the optimized 1920px hero returned 210,226 bytes.

Chrome device emulation at 390 x 844 passed: document width equals viewport width, the mobile menu opens and closes, and room links preserve selected dates and guest count after using homepage navigation. The first browser check exposed navigation dropping the search; the correction passed the repeated check against the final build. See `verification/mobile.png`, `verification/browser-results.json` and `verification/check-preview.cjs`. HTTP smoke checks returned 400 for phone-only lookup and 401 for an unauthenticated owner edit.

No database credentials were present in the workspace. Local public preview uses fallback catalog/settings and empty reviews. No authenticated owner workflow, PostgreSQL concurrency, real payment/refund flow or external OTA propagation has been verified. Build and mocked tests do not establish these behaviors.

## Remaining work and release gate

Persistent operating modes with frozen export snapshots; explicit publication consent; feed-owned identities and migration/backfill; distributed sync leases; immutable invoices; payment/refund idempotency and durable recovery; PostgreSQL integration tests; authenticated browser tests; actual MakeMyTrip/Goibibo incident evidence.

No schema changes, live database mutations or deployment were performed. Review previously republished events before deploying the exporter change: an OTA may remove its copies when those events leave the website feed. Keep production readiness at NO-GO until the outstanding operational checks are complete. See `stabilization.md` for the migration and recovery plan.
