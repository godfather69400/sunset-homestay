import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma, PrismaClient } from "@prisma/client";
import { purgePastCalendarOperations, recordCalendarDateChanges, recordCalendarOperation } from "../src/lib/calendar-operations";
import { addDays, parseDateKey, todayKeyIst, toDateKey } from "../src/lib/utils";

test("calendar activity logs only future nights and logs date changes without repeating unchanged nights", async () => {
  const today = parseDateKey(todayKeyIst())!;
  const rows: Record<string, unknown>[] = [];
  const tx = {
    calendarOperationLog: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        rows.push(...data);
        return { count: data.length };
      },
    },
  } as unknown as Prisma.TransactionClient;

  await recordCalendarOperation(tx, {
    roomId: "room",
    checkIn: addDays(today, -1),
    checkOut: addDays(today, 2),
    action: "BLOCKED",
    origin: "OWNER_BLOCK",
    sourceOta: "MMT",
  });
  assert.deepEqual(
    rows.map(row => [toDateKey(row.stayDate as Date), row.action, row.destination]).sort(),
    [
      [toDateKey(today), "BLOCKED", null],
      [toDateKey(addDays(today, 1)), "BLOCKED", null],
    ].sort(),
  );
  rows.length = 0;

  await recordCalendarOperation(tx, {
    roomId: "room",
    checkIn: today,
    checkOut: addDays(today, 2),
    action: "BLOCKED",
    origin: "WEBSITE_BOOKING",
    publishToOtas: true,
  });
  assert.deepEqual(
    rows.map(row => row.destination).sort(),
    [null, null, "AIRBNB", "AIRBNB", "BOOKING_COM", "BOOKING_COM", "MMT", "MMT"].sort(),
  );
  rows.length = 0;

  await recordCalendarDateChanges(tx, {
    roomId: "room",
    previous: { checkIn: today, checkOut: addDays(today, 3) },
    next: { checkIn: addDays(today, 1), checkOut: addDays(today, 4) },
    origin: "OTA_SYNC",
    sourceOta: "MMT",
  });
  assert.deepEqual(
    rows.map(row => [toDateKey(row.stayDate as Date), row.action, row.destination]).sort(),
    [
      [toDateKey(today), "UNBLOCKED", null],
      [toDateKey(addDays(today, 3)), "BLOCKED", null],
    ].sort(),
  );
  rows.length = 0;

  await recordCalendarDateChanges(tx, {
    roomId: "room",
    previous: { checkIn: today, checkOut: addDays(today, 3) },
    next: { checkIn: addDays(today, 1), checkOut: addDays(today, 4) },
    origin: "WEBSITE_BOOKING",
    publishToOtas: true,
  });
  assert.deepEqual(
    rows.map(row => [row.action, row.destination]).sort(),
    [
      ["UNBLOCKED", null],
      ["UNBLOCKED", "AIRBNB"],
      ["UNBLOCKED", "BOOKING_COM"],
      ["UNBLOCKED", "MMT"],
      ["BLOCKED", null],
      ["BLOCKED", "AIRBNB"],
      ["BLOCKED", "BOOKING_COM"],
      ["BLOCKED", "MMT"],
    ].sort(),
  );
});

test("calendar activity cleanup deletes only dates before the current local day", async () => {
  let deletedBefore: Date | null = null;
  const client = {
    calendarOperationLog: {
      deleteMany: async ({ where }: { where: { stayDate: { lt: Date } } }) => {
        deletedBefore = where.stayDate.lt;
        return { count: 1 };
      },
    },
  } as unknown as PrismaClient;
  await purgePastCalendarOperations(client);
  assert.equal(toDateKey(deletedBefore!), todayKeyIst());
});
