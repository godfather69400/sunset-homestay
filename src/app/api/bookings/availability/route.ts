import { refreshStaleCalendars } from "@/lib/ical";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { expireStalePendingBookings, parseStayDates } from "@/lib/availability";
import { roomCombinations } from "@/lib/room-allocation";
import { quoteStay } from "@/lib/pricing";
import { availabilityQuerySchema } from "@/lib/validations";
import { CALENDAR_UNAVAILABLE, feedsReady } from "@/lib/calendar-health";
import { allowsAvailabilitySearch, getWebsiteMode, modeNotice } from "@/lib/operating-mode";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const mode = await getWebsiteMode();
    if (!allowsAvailabilitySearch(mode)) {
      return NextResponse.json({ error: modeNotice(mode), mode }, { status: 503 });
    }
    const { searchParams } = new URL(request.url);
    const parsed = availabilityQuerySchema.safeParse({
      checkIn: searchParams.get("checkIn"),
      checkOut: searchParams.get("checkOut"),
      guests: searchParams.get("guests") ?? 2,
      roomId: searchParams.get("roomId") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { checkIn, checkOut } = parseStayDates(parsed.data.checkIn, parsed.data.checkOut);
    const rooms = await prisma.room.findMany({
      where: {
        isActive: true,
        id: parsed.data.roomId,
      },
      include: {
        priceOverrides: {
          where: { date: { gte: checkIn, lt: checkOut } },
        },
      },
      orderBy: { sortOrder: "asc" },
    });

    await refreshStaleCalendars(parsed.data.roomId);
    const feeds = await prisma.icalFeed.findMany({ where: { roomId: { in: rooms.map(room => room.id) } } });
    if (!feedsReady(feeds)) return NextResponse.json({ error: CALENDAR_UNAVAILABLE }, { status: 503 });
    await expireStalePendingBookings();
    const occupied = await prisma.booking.findMany({
      where: { roomId: { in: rooms.map(room => room.id) }, blocksInventory: true, paymentStatus: { in: ["PAID", "PENDING"] }, checkIn: { lt: checkOut }, checkOut: { gt: checkIn } },
      select: { roomId: true },
    });
    const unavailable = new Set(occupied.map(booking => booking.roomId));
    const results = rooms.map(room => {
        const available = !unavailable.has(room.id);
        const quote = quoteStay(room.basePrice, checkIn, checkOut, room.priceOverrides);
        return {
          roomId: room.id,
          slug: room.slug,
          name: room.name,
          available,
          maxGuests: room.maxGuests,
          fitsGroup: room.maxGuests >= parsed.data.guests,
          nights: quote.nights,
          totalAmount: quote.totalAmount,
          breakdown: quote.breakdown,
        };
      });

    return NextResponse.json({ checkIn: parsed.data.checkIn, checkOut: parsed.data.checkOut, results, combinations: roomCombinations(results, parsed.data.guests), availableCapacity: results.filter(room => room.available).reduce((sum, room) => sum + room.maxGuests, 0) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Availability check failed" },
      { status: 503 },
    );
  }
}
