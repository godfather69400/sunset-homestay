import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { purgePastCalendarOperations } from "@/lib/calendar-operations";
import { parseDateKey, todayKeyIst } from "@/lib/utils";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await purgePastCalendarOperations();
    const today = parseDateKey(todayKeyIst())!;
    const operations = await prisma.calendarOperationLog.findMany({
      where: { stayDate: { gte: today } },
      include: { room: { select: { name: true } } },
      orderBy: [{ occurredAt: "desc" }, { stayDate: "asc" }],
      take: 200,
    });
    return NextResponse.json({
      operations: operations.map(operation => ({
        id: operation.id,
        roomName: operation.room.name,
        stayDate: operation.stayDate.toISOString().slice(0, 10),
        action: operation.action,
        origin: operation.origin,
        sourceOta: operation.sourceOta,
        destination: operation.destination,
        occurredAt: operation.occurredAt,
      })),
    });
  } catch (error) {
    console.error("Could not load upcoming calendar activity", error);
    return NextResponse.json({ error: "Could not load calendar activity." }, { status: 503 });
  }
}
