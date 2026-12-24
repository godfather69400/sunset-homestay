import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildOutboundCalendar } from "@/lib/ical";
import { acquireOperatingModeLock, getWebsiteMode } from "@/lib/operating-mode";
import { CalendarExportChannel } from "@prisma/client";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

type RouteContext = { params: { roomId: string } };

export async function GET(request: Request, { params }: RouteContext) {
  const roomId = params.roomId.replace(/\.ics$/i, "");
  const requestedChannel = new URL(request.url).searchParams.get("channel");
  const channel: CalendarExportChannel = requestedChannel === "MMT" || requestedChannel === "AIRBNB" || requestedChannel === "BOOKING_COM"
    ? requestedChannel
    : "ALL";
  const result = await prisma.$transaction(async tx => {
    await acquireOperatingModeLock(tx);
    const mode = await getWebsiteMode(tx);
    const room = await tx.room.findFirst({
      where: {
        OR: [{ id: roomId }, { slug: roomId }],
        ...(mode === "SHOWCASE" ? {} : { isActive: true }),
      },
    });
    if (!room) return null;

    if (mode === "SHOWCASE") {
      const snapshot = await tx.icalSnapshot.findUnique({
        where: { roomId_channel: { roomId: room.id, channel } },
      });
      if (snapshot) return { room, content: snapshot.content };
      if (!room.isActive) return null;
    }

    const bookings = await tx.booking.findMany({
      where: {
        roomId: room.id,
        blocksInventory: true,
        paymentStatus: "PAID",
        checkOut: { gt: new Date() },
      },
      select: {
        id: true,
        bookingNumber: true,
        checkIn: true,
        checkOut: true,
        source: true,
        paymentStatus: true,
        blocksInventory: true,
      },
      orderBy: { checkIn: "asc" },
    });
    const content = buildOutboundCalendar(room.name, room.id, bookings, channel).toString();
    await tx.icalSnapshot.upsert({
      where: { roomId_channel: { roomId: room.id, channel } },
      update: { content },
      create: { roomId: room.id, channel, content },
    });
    return { room, content };
  });

  if (!result) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  return new NextResponse(result.content, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.room.slug}.ics"`,
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
