import assert from "node:assert/strict";
import { test } from "node:test";
import { Booking, PrismaClient } from "@prisma/client";
import { adminInvoiceSchema } from "../src/lib/validations";
import { parseDateKey, todayKeyIst, addDays, toDateKey } from "../src/lib/utils";

test("OTA snapshots reconcile cancellations, changes, reflected blocks and independent sources", async () => {
  const start = addDays(parseDateKey(todayKeyIst())!, 10);
  const end = addDays(start, 2);
  const nextStart = addDays(start, 5);
  const nextEnd = addDays(nextStart, 2);
  let websiteMode = "LIVE";
  const day = (date: Date) => toDateKey(date).replace(/-/g, "");
  const feed = { id: "feed", roomId: "room", otaName: "MMT", importUrl: "https://ota.example/calendar", updatedAt: new Date(), lastError: `Room: same-uid overlaps BLK-20260101-ABCD (${toDateKey(start)} to ${toDateKey(end)})` as string | null, room: { name: "Room" } };
  const rows: Partial<Booking>[] = [
    { id: "manual", roomId: "room", source: "MANUAL", bookingNumber: "BLK-20260101-ABCD", paymentStatus: "PAID", blocksInventory: true, checkIn: start, checkOut: end },
    { id: "airbnb", roomId: "room", source: "ICAL_AIRBNB", bookingNumber: "AIR-20260101-ABCD", paymentStatus: "PAID", blocksInventory: true, icalUid: "same-uid", checkIn: addDays(start, 21), checkOut: addDays(start, 22) },
  ];
  const operationLogs: Record<string, unknown>[] = [];
  const transaction = {
    $queryRaw: async () => [],
    calendarOperationLog: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        operationLogs.push(...data);
        return { count: data.length };
      },
    },
    siteSetting: {
      findUnique: async () => ({ websiteMode }),
    },
    icalFeed: {
      findUnique: async () => ({ ...feed }),
      update: async ({ data }: { data: Partial<typeof feed> }) => Object.assign(feed, data, { updatedAt: new Date(feed.updatedAt.getTime() + 1) }),
    },
    booking: {
      findMany: async ({ where }: { where: { roomId: string; source?: string } }) =>
        rows.filter(row => row.roomId === where.roomId && (!where.source || row.source === where.source)).map(row => ({ ...row })),
      findFirst: async ({ where }: { where: { roomId: string; id?: { not: string }; checkIn: { lt: Date }; checkOut: { gt: Date } } }) =>
        rows.find(row => row.roomId === where.roomId && row.id !== where.id?.not && row.paymentStatus === "PAID" && row.checkIn! < where.checkIn.lt && row.checkOut! > where.checkOut.gt),
      update: async ({ where, data }: { where: { id: string }; data: Partial<Booking> }) => Object.assign(rows.find(row => row.id === where.id)!, data),
      create: async ({ data }: { data: Partial<Booking> }) => {
        const row = { blocksInventory: true, ...data, id: String(rows.length) };
        rows.push(row);
        return row;
      },
    },
  };
  const globalState = globalThis as unknown as { prisma?: PrismaClient };
  const previous = globalState.prisma;
  globalState.prisma = { ...transaction, $transaction: async (action: (tx: typeof transaction) => unknown) => action(transaction) } as unknown as PrismaClient;
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;
  let payload = "";
  globalThis.fetch = async () => { fetchCount++; return new Response(payload); };
  const event = (uid: string, from: Date, to: Date, status = "CONFIRMED") => [
    "BEGIN:VEVENT", "UID:" + uid, "DTSTART;VALUE=DATE:" + day(from), "DTEND;VALUE=DATE:" + day(to), "STATUS:" + status, "END:VEVENT",
  ].join("\r\n");
  const calendar = (...events: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events, "END:VCALENDAR"].join("\r\n");
  try {
    const { syncInboundFeed, buildOutboundCalendar } = await import("../src/lib/ical");
    const imported = () => rows.find(row => row.source === "ICAL_MMT");
    payload = calendar(event("same-uid", start, end), event("BLK-20260101-ABCD", start, end));
    const initial = await syncInboundFeed(feed.id);
    assert.equal(initial.imported, 1);
    assert.equal(initial.errors.length, 1);
    assert.equal(imported()?.paymentStatus, "PAID");
    assert.equal(rows.length, 3);
    const originalId = imported()?.id;
    assert.equal(toDateKey(imported()!.checkOut!), toDateKey(end));
    payload = calendar(event("same-uid", nextStart, nextEnd));
    await syncInboundFeed(feed.id);
    assert.equal(imported()?.id, originalId);
    assert.equal(toDateKey(imported()!.checkIn!), toDateKey(nextStart));

    payload = "unavailable";
    await assert.rejects(syncInboundFeed(feed.id));
    assert.equal(imported()?.paymentStatus, "PAID");

    const logsBeforeMissingEvent = operationLogs.length;
    payload = calendar();
    const missing = await syncInboundFeed(feed.id);
    assert.equal(missing.released, 0);
    assert.ok(missing.errors.some(error => error.includes("Retained missing event")));
    assert.equal(operationLogs.length, logsBeforeMissingEvent);
    assert.equal(imported()?.paymentStatus, "PAID");
    assert.equal(rows[0].paymentStatus, "PAID");
    assert.equal(rows[1].paymentStatus, "PAID");

    payload = calendar(event("same-uid", nextStart, nextEnd));
    await syncInboundFeed(feed.id);
    assert.equal(imported()?.id, originalId);
    assert.equal(imported()?.paymentStatus, "PAID");
    assert.equal(imported()?.cancelledAt, null);
    const logsBeforeUnchangedSync = operationLogs.length;
    await syncInboundFeed(feed.id);
    assert.equal(operationLogs.length, logsBeforeUnchangedSync);

    payload = calendar(event("same-uid", nextStart, nextEnd), event("second-uid", addDays(nextEnd, 1), addDays(nextEnd, 2)));
    await syncInboundFeed(feed.id);
    payload = calendar(event("same-uid", nextStart, nextEnd, "CANCELLED")).replace("VERSION:2.0", "VERSION:2.0\r\nMETHOD:CANCEL");
    assert.equal((await syncInboundFeed(feed.id)).released, 1);
    assert.equal(imported()?.paymentStatus, "CANCELLED");
    assert.equal(rows.find(row => row.icalUid?.endsWith("second-uid"))?.paymentStatus, "PAID");
    assert.ok(operationLogs.some(operation => operation.action === "UNBLOCKED" && operation.origin === "OTA_CANCELLATION"));
    assert.ok(operationLogs.filter(operation => operation.origin === "OTA_CANCELLATION").every(operation => operation.sourceOta === "MMT" && operation.destination !== "MMT"));
    const activeMmtBooking = rows.find(row => row.source === "ICAL_MMT" && row.icalUid?.endsWith("second-uid"))!;
    const mmtExport = buildOutboundCalendar("Room", "room", rows.filter(row => row.paymentStatus === "PAID") as Booking[], "MMT").toString();
    assert.ok(!mmtExport.includes(activeMmtBooking.bookingNumber!));
    assert.ok(mmtExport.includes("BLK-20260101-ABCD"));
    assert.ok(mmtExport.includes("AIR-20260101-ABCD"));
    const genericExport = buildOutboundCalendar("Room", "room", rows.filter(row => row.paymentStatus === "PAID") as Booking[]).toString();
    assert.ok(genericExport.includes(activeMmtBooking.bookingNumber!), activeMmtBooking.bookingNumber);
    const direct = buildOutboundCalendar("Room", "room", [{ id: "direct", bookingNumber: "SPH-20260101-ABCD", source: "DIRECT", paymentStatus: "PAID", blocksInventory: true, checkIn: start, checkOut: end }]).toString();
    assert.ok(direct.includes("SPH-20260101-ABCD"));
    assert.ok(direct.includes(`DTSTART;VALUE=DATE:${day(start)}`));
    assert.ok(direct.includes(`DTEND;VALUE=DATE:${day(end)}`));
    websiteMode = "SHOWCASE";
    const fetchesBeforePause = fetchCount;
    const paused = await syncInboundFeed(feed.id);
    assert.equal(paused.skipped, 1);
    assert.equal(fetchCount, fetchesBeforePause);
  } finally {
    globalThis.fetch = originalFetch;
    globalState.prisma = previous;
  }
});

test("stay dates reject invalid dates and permit historical invoice dates", () => {
  assert.equal(parseDateKey("2025-02-30"), null);
  assert.equal(parseDateKey("2024-02-29") && toDateKey(parseDateKey("2024-02-29")!), "2024-02-29");
});

test("admin invoices accept historical stays and zero or partial payments, but reject excess payments", () => {
  const invoice = {
    roomId: "room", guestName: "Guest", guestPhone: "", guestEmail: "", guestCount: 1,
    checkIn: "2022-04-01", checkOut: "2022-04-03", totalAmount: 3000, depositAmount: 1000,
  };
  assert.equal(adminInvoiceSchema.safeParse(invoice).success, true);
  assert.equal(adminInvoiceSchema.safeParse({ ...invoice, depositAmount: 0 }).success, true);
  assert.equal(adminInvoiceSchema.safeParse({ ...invoice, totalAmount: 0, depositAmount: 0 }).success, true);
  assert.equal(adminInvoiceSchema.safeParse({ ...invoice, depositAmount: 3001 }).success, false);
});

test("lookup requires both credentials", async () => {
 const { bookingLookupSchema } = await import("../src/lib/validations");
 assert.equal(bookingLookupSchema.safeParse({ bookingNumber: "SPH-1234" }).success, false);
 assert.equal(bookingLookupSchema.safeParse({ guestPhone: "9876543210" }).success, false);
 assert.equal(bookingLookupSchema.safeParse({ bookingNumber: "SPH-1234", guestPhone: "9876543210" }).success, true);
});

test("outbound calendars include safe inventory blocks and exclude each channel's own imported reservations", async () => {
  const { buildOutboundCalendar } = await import("../src/lib/ical");
  const base = { id: "test", bookingNumber: "SPH-20260101-TEST", checkIn: new Date("2030-01-01"), checkOut: new Date("2030-01-03"), source: "DIRECT", paymentStatus: "PAID", blocksInventory: true };
  for (const change of [
    { paymentStatus: "PENDING" }, { paymentStatus: "CANCELLED" },
    { paymentStatus: "FAILED" }, { blocksInventory: false },
  ]) {
    const calendar = buildOutboundCalendar("Room", "room", [{ ...base, ...change }]).toString();
    assert.ok(!calendar.includes(base.bookingNumber), JSON.stringify(change));
  }
  for (const [source, channel] of [
    ["DIRECT", "MMT"],
    ["MANUAL", "AIRBNB"],
    ["ICAL_MMT", "MMT"],
    ["ICAL_AIRBNB", "AIRBNB"],
    ["ICAL_BOOKING", "BOOKING_COM"],
  ] as const) {
    const bookingNumber = `${source}-20300101-TEST`;
    const booking = { ...base, bookingNumber, source };
    const generic = buildOutboundCalendar("Room", "room", [booking]).toString();
    assert.ok(generic.includes(bookingNumber));
    const ownChannel = buildOutboundCalendar("Room", "room", [booking], channel).toString();
    if (source.startsWith("ICAL_")) assert.ok(!ownChannel.includes(bookingNumber));
    else assert.ok(ownChannel.includes(bookingNumber));
  }
});
