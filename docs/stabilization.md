# Stabilization audit and phased delivery

## Audit before implementation

Reviewed checkout: 7825620. No production database, OTA snapshots, provider logs or authenticated browser sessions were available during this audit.

Confirmed defects:
- `src/app/api/ical/[roomId]/route.ts`: GET refreshes inbound feeds and exports other channels' imported bookings.
- `src/lib/ical.ts`, `syncInboundFeed`: absence from a single snapshot cancels future imported blocks; a partial or rolling snapshot can therefore release inventory incorrectly.
- `src/lib/ical.ts`, `syncAllInboundFeeds`: freshness uses `updatedAt`, including failed attempts, instead of successful sync time.
- `src/lib/validations.ts`, `bookingLookupSchema`, and lookup route: one credential permits private stay and financial detail lookup.
- `package.json`: build pushes schema and seeds production data; `prisma/seed.ts` reactivates inactive rooms.

Calendar incident: these are confirmed local failure mechanisms, not proof of what happened at MakeMyTrip. Exact attribution requires timestamped OTA input/output snapshots, room mappings and provider polling history. No claim about Goibibo/MMT shared inventory is established.

## Target and priority plan

Phase 1: read-only direct-owned exports, conservative missing-event retention, successful-sync freshness, dual-credential lookup, safe builds and inactive-room preservation. Without a publication consent field, manual blocks stay local. This changes outbound content: review provider snapshots before deployment because removal of previously exported imported/manual events may release their remote copies.

Phase 2: additive feed ownership, recurrence identity, sync run/audit history, database leases, publication consent and persisted export snapshots. Add LIVE/ENQUIRY_ONLY/SHOWCASE gates with reconciliation requirements. Move guest-triggered sync to background only after a reliable scheduler and stale-data rejection policy exist.

Phase 3: separate reservation/payment/refund states, durable provider event ledger, idempotency and recovery outbox; immutable invoices and explicit reservation/publication choices.

Phase 4: owner calendar usability, browser coverage, PostgreSQL concurrency tests, mobile/accessibility checks and controlled external OTA verification.

## Migration and release plan

Phase 1 requires no database migration. Before later migrations: obtain and verify a database backup, baseline the existing schema into reviewed migration history, apply additive migrations in staging, backfill ownership without guessing uncertain lineage, validate counts and constraints, then deploy compatible code. Never run `migrate deploy` against an unbaselined live schema. Keep recovery additive; never roll back by deleting financial/history records.

## Acceptance matrix

Phase 1 automated: imported rows never exported, manual rows default local, pending/cancelled/invoice-only rows excluded, stable direct UIDs, malformed feeds retain inventory, missing/empty snapshots retain blocks with warnings, explicit cancellation affects only its channel, independent overlaps survive, both lookup credentials required. Run tests, lint and TypeScript.

Outstanding gates: actual PostgreSQL races, operating mode transitions, feed replacement/recurrences, payment/refund retry and crash recovery, invoice immutability, authenticated browser journeys and real OTA before/after snapshots. Unit tests cannot establish provider behavior.

## Owner and incident guide

Until verified, manage OTA inventory at its originating provider. Missing feed events now retain local blocks for review; verify cancellation at the source rather than deleting independent reservations. A published ICS event is not evidence that an OTA consumed it. Capture snapshots and successful sync times before incident changes. Do not deploy this export-policy change until the owner has reviewed existing external dependencies.

Go/no-go: NO-GO for asserting production readiness or enabling new direct-booking operations on the strength of this patch. Existing payment and refund obligations still need operational monitoring. No production deployment or external OTA mutation is part of this phase. Rollback uses the previous application artifact, but restoring the old exporter reintroduces the reflection risk and needs the same inventory review.

## Phase 1 execution

Modified: calendar exporter route and shared iCalendar logic, lookup validation and UI, build script, room seed, regression tests and README. No schema changes or database operations were performed.

Validation: all 8 Node tests passed; TypeScript `--noEmit` passed; Next lint passed with no warnings; the production build passed. Node test workers required execution outside the restricted sandbox after `spawn EPERM`. The build emitted a Prisma configuration deprecation warning. PostgreSQL integration, browser and external OTA tests were not run.

Remaining limitations: missing-event retention favors inventory safety over automatic release and can keep stale local blocks; recurrence support, feed-specific identity, publication consent, distributed leases and persisted paused export snapshots remain unimplemented. Guest requests still refresh stale feeds. Lookup now needs both credentials, but OTP authentication and persistent rate limiting remain outstanding. Operating modes and financial recovery work are future phases, not delivered features.
