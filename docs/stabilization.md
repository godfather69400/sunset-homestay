# Stabilization audit and phased delivery

## Audit before implementation

Reviewed checkout: 7825620. No production database, OTA snapshots, provider logs or authenticated browser sessions were available during this audit.

Confirmed defects:
- `src/app/api/ical/[roomId]/route.ts`: the earlier exporter refreshed inbound feeds during GET. Commit `5057ee2` correctly removed that side effect but also narrowed the exported data to direct bookings only, unintentionally withdrawing owner blocks and other-channel reservations.
- `src/lib/ical.ts`, `syncInboundFeed`: absence from a single snapshot cancels future imported blocks; a partial or rolling snapshot can therefore release inventory incorrectly.
- `src/lib/ical.ts`, `syncAllInboundFeeds`: freshness uses `updatedAt`, including failed attempts, instead of successful sync time.
- `src/lib/validations.ts`, `bookingLookupSchema`, and lookup route: one credential permits private stay and financial detail lookup.
- `package.json`: build pushes schema and seeds production data; `prisma/seed.ts` reactivates inactive rooms.

Export regression found during follow-up: commit `5057ee2` changed channel-specific exports into direct-paid-only exports. That removed owner-created manual blocks and reservations imported from other OTA feeds from the outgoing iCalendar documents. An OTA can interpret those removed events as released inventory. The current working tree restores channel-specific exports: confirmed inventory blocks are shared to other channel feeds, excluding the destination channel's own imported reservations.

Calendar incident: these are confirmed local failure mechanisms, not proof of what happened at MakeMyTrip. Exact attribution requires timestamped OTA input/output snapshots, room mappings and provider polling history. No claim about Goibibo/MMT shared inventory is established.

## Target and priority plan

Phase 1: read-only channel-specific exports, conservative missing-event retention, successful-sync freshness, dual-credential lookup, safe builds and inactive-room preservation. Confirmed direct reservations, explicit owner blocks and imported reservations from other channels are included in each channel's feed; the destination channel's own imported blocks are excluded. Existing OTA inventory remains local when its source event disappears unless the OTA explicitly cancels it.

Phase 2: persistent LIVE/ENQUIRY_ONLY/SHOWCASE gates and saved export snapshots are implemented in the current working tree. Additive feed ownership, recurrence identity, sync run/audit history, database leases and publication consent remain future work. Move guest-triggered sync to background only after a reliable scheduler and stale-data rejection policy exist.

Phase 3: separate reservation/payment/refund states, durable provider event ledger, idempotency and recovery outbox; immutable invoices and explicit reservation/publication choices.

Phase 4: owner calendar usability, browser coverage, PostgreSQL concurrency tests, mobile/accessibility checks and controlled external OTA verification.

## Migration and release plan

Phase 1 required no database migration. The current work adds a `WebsiteMode` enum, per-channel `IcalSnapshot` rows, and `CalendarOperationLog` rows for upcoming stay dates. No migration history or production database access is available in this repository context, so no production schema change has been applied. Before release, obtain and verify a database backup, inspect and baseline the actual deployed schema into reviewed migration history, apply the exact additive schema change in staging, verify existing settings and room relations, then deploy compatible code only after the production schema is ready. Do not run `prisma db push` or `migrate deploy` against an unverified/unbaselined live schema. Past operation-date rows are deleted during the daily sync and when the owner opens the log. Keep recovery additive; never roll back by deleting financial/history records.

## Acceptance matrix

Automated: each channel excludes its own imported reservations while retaining confirmed direct, manual and other-channel reservations; pending/cancelled/non-blocking rows are excluded; malformed feeds retain inventory; missing events retain blocks; explicit cancellation affects only its source; date-change logs avoid recording unchanged nights; past-date log rows are pruned.

Outstanding gates: actual PostgreSQL races and operating-mode transition integration, feed replacement/recurrences, payment/refund retry and crash recovery, invoice immutability, authenticated browser journeys and real OTA before/after snapshots. Unit tests cannot establish provider behavior.

## Owner and incident guide

Manage OTA inventory at its originating provider. Missing feed events now retain local blocks for review; verify cancellation at the source rather than deleting independent reservations. If an OTA already reopened an affected date, re-block it directly in that OTA; changing our export cannot confirm or reverse a remote action. A published ICS event is not evidence that an OTA consumed it. Capture snapshots and successful sync times before incident changes. A later feed failure does not automatically pause bookings on a site already in Live mode; switch to Enquiry only while investigating to stop new online bookings without pausing calendar sync.

Operating modes: Live permits online booking and calendar sync; Enquiry only disables booking but preserves search and sync; Showcase disables booking and inbound sync while serving saved per-channel outbound snapshots. Switching to Live forces feed reconciliation and remains blocked until feeds are healthy. These gates reduce risk but do not make iCalendar transactional: independent OTA polling, caching, mapping errors and bookings arriving between polls can still cause conflicts. Activity logs record what this application changed or included in its feed, not whether an OTA imported it. Urgent inventory changes must be made at the source OTA and reconciled here.

Release decision: the owner approved a monitored production release after the Supabase schema check and automated validation passed, accepting that no separate staging OTA-consumption test is available. This is not a claim of zero conflicts or full production verification. Monitor calendar feeds and owner-visible activity after deployment; iCalendar polling, caching and provider behavior can still cause discrepancies. Existing payment and refund obligations also need operational monitoring. Rollback uses the previous application artifact, but restoring the old exporter reintroduces the reflection risk and needs the same inventory review.

Operating-mode incident: production logs showed Prisma could not deserialize the `void` result from `SELECT pg_advisory_xact_lock(...)` through `$queryRaw`. Since the shared lock guards booking, calendar and operating-mode operations, this broke those lock-protected requests. The query now returns a boolean while still acquiring the transaction-scoped lock.

## Phase 1 execution

Modified: calendar exporter route and shared iCalendar logic, lookup validation and UI, build script, room seed, regression tests and README. No schema changes or database operations were performed.

Validation at that phase: all 8 Node tests passed; TypeScript `--noEmit` passed; Next lint passed with no warnings; the production build passed. Node test workers required execution outside the restricted sandbox after `spawn EPERM`. The build emitted a Prisma configuration deprecation warning. PostgreSQL integration, browser and external OTA tests were not run.

## Current working-tree verification

Prisma Client generation succeeded; all 14 automated Node tests passed; Next lint and the production build/type check passed. The owner verified the production Supabase enums, required columns/defaults, keys, foreign keys and indexes. The operating-mode and activity-log UI have not been tested against an authenticated browser session. PostgreSQL concurrency, payment/refund callbacks and live OTA behavior remain unverified.

Remaining limitations: missing-event retention favors inventory safety over automatic release and can keep stale local blocks; recurrence support, feed-specific identity, publication consent and distributed leases remain unimplemented. Guest requests still refresh stale feeds. Lookup now needs both credentials, but OTP authentication and persistent rate limiting remain outstanding. Operating-mode database transitions and external OTA behavior still require integration validation.
