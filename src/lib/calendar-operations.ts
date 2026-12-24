import { CalendarExportChannel, CalendarLogAction, CalendarLogOrigin, OtaName, Prisma, PrismaClient } from "@prisma/client";
import { eachNight, parseDateKey, todayKeyIst, toDateKey } from "./utils";
import { prisma } from "./prisma";

const OUTBOUND_CHANNELS: CalendarExportChannel[] = ["MMT", "AIRBNB", "BOOKING_COM"];

type OperationContext = {
  roomId: string;
  action: CalendarLogAction;
  origin: CalendarLogOrigin;
  sourceOta?: OtaName | null;
  publishToOtas?: boolean;
};

function upcomingNights(checkIn: Date, checkOut: Date) {
  const today = parseDateKey(todayKeyIst())!;
  return eachNight(checkIn, checkOut).filter(date => date >= today);
}

async function recordDates(
  tx: Prisma.TransactionClient,
  context: OperationContext,
  dates: Date[],
) {
  if (!dates.length) return;
  const destinations = context.publishToOtas
    ? OUTBOUND_CHANNELS.filter(channel => channel !== context.sourceOta)
    : [];
  const rows = dates.flatMap(stayDate => [
    {
      roomId: context.roomId,
      stayDate,
      action: context.action,
      origin: context.origin,
      sourceOta: context.sourceOta ?? null,
      destination: null,
    },
    ...destinations.map(destination => ({
      roomId: context.roomId,
      stayDate,
      action: context.action,
      origin: context.origin,
      sourceOta: context.sourceOta ?? null,
      destination,
    })),
  ]);
  await tx.calendarOperationLog.createMany({ data: rows });
}

export async function recordCalendarOperation(
  tx: Prisma.TransactionClient,
  context: OperationContext & { checkIn: Date; checkOut: Date },
) {
  await recordDates(tx, context, upcomingNights(context.checkIn, context.checkOut));
}

export async function recordCalendarDateChanges(
  tx: Prisma.TransactionClient,
  context: Omit<OperationContext, "action"> & {
    previous: { checkIn: Date; checkOut: Date };
    next: { checkIn: Date; checkOut: Date };
  },
) {
  const previous = new Map(upcomingNights(context.previous.checkIn, context.previous.checkOut).map(date => [toDateKey(date), date]));
  const next = new Map(upcomingNights(context.next.checkIn, context.next.checkOut).map(date => [toDateKey(date), date]));
  const released = Array.from(previous).filter(([date]) => !next.has(date)).map(([, date]) => date);
  const added = Array.from(next).filter(([date]) => !previous.has(date)).map(([, date]) => date);
  const operation = {
    roomId: context.roomId,
    origin: context.origin,
    sourceOta: context.sourceOta,
    publishToOtas: context.publishToOtas,
  };
  await recordDates(tx, { ...operation, action: "UNBLOCKED" }, released);
  await recordDates(tx, { ...operation, action: "BLOCKED" }, added);
}

export async function purgePastCalendarOperations(client: PrismaClient = prisma) {
  const today = parseDateKey(todayKeyIst())!;
  return client.calendarOperationLog.deleteMany({ where: { stayDate: { lt: today } } });
}
