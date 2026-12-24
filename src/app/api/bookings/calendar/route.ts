import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { refreshStaleCalendars } from "@/lib/ical";
import { expireStalePendingBookings } from "@/lib/availability";
import { addDays, eachNight, parseDateKey, todayKeyIst, toDateKey } from "@/lib/utils";
import { CALENDAR_UNAVAILABLE, feedsReady } from "@/lib/calendar-health";
import { getWebsiteMode, modeNotice } from "@/lib/operating-mode";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  try {
    const mode = await getWebsiteMode();
    if (mode === "SHOWCASE") {
      return NextResponse.json({ mode, dates: {}, message: modeNotice(mode) });
    }
    await refreshStaleCalendars();
    const feeds = await prisma.icalFeed.findMany({ where: { room: { isActive: true } } });
    if (!feedsReady(feeds)) return NextResponse.json({ error: CALENDAR_UNAVAILABLE }, { status: 503 });
    await expireStalePendingBookings();
    const from = parseDateKey(todayKeyIst())!;
    const to = addDays(from, 366);
    const rooms = await prisma.room.findMany({
      where: { isActive: true },
      select: { maxGuests: true, bookings: {
        where: { blocksInventory: true, paymentStatus: { in: ["PAID", "PENDING"] }, checkIn: { lt: to }, checkOut: { gt: from } },
        select: { checkIn: true, checkOut: true },
      } },
    });
    const dates: Record<string, { rooms: number; capacity: number }> = {};
    for (const night of eachNight(from, to)) {
      const open = rooms.filter(room => !room.bookings.some(booking => booking.checkIn <= night && booking.checkOut > night));
      dates[toDateKey(night)] = { rooms: open.length, capacity: open.reduce((sum, room) => sum + room.maxGuests, 0) };
    }
    return NextResponse.json({ mode, dates });
  } catch {
    return NextResponse.json({ error: "Could not load live availability." }, { status: 503 });
  }
}
