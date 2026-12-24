import { refreshStaleCalendars } from "@/lib/ical";
import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addDays, eachNight, startOfDay, toDateKey } from "@/lib/utils";
import { expireStalePendingBookings } from "@/lib/availability";
import { quoteStay } from "@/lib/pricing";
import { calendarEntries } from "@/lib/owner-calendar";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const monthParam = new URL(request.url).searchParams.get("month");
  if (monthParam && !/^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)) return NextResponse.json({ error: "Invalid month" }, { status: 400 });
  const base = monthParam ? new Date(`${monthParam}-01T00:00:00`) : startOfDay(new Date());
  const year = base.getFullYear();
  const month = base.getMonth();
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 1);

  try {
    await refreshStaleCalendars();
    await expireStalePendingBookings();
    const rooms = await prisma.room.findMany({
      where: { isActive: true },
      include: {
        bookings: {
          where: {
            blocksInventory: true,
            paymentStatus: { in: ["PAID", "PENDING"] },
            checkIn: { lt: end },
            checkOut: { gt: start },
          },
        },
        priceOverrides: {
          where: { date: { gte: start, lt: end } },
        },
        icalFeeds: true,
      },
      orderBy: { sortOrder: "asc" },
    });

    const days = eachNight(start, end).map((date) => toDateKey(date));

  const payload = rooms.map((room) => {
    const entries = calendarEntries(days, room.bookings);
    const occupancy = Object.fromEntries(days.map(day => [day, {
      ...(entries[day][0] ?? { status: "available" }), entries: entries[day],
    }]));

    const prices: Record<string, number> = {};
    for (const day of days) {
      const quote = quoteStay(room.basePrice, new Date(day), addDays(new Date(day), 1), room.priceOverrides);
      prices[day] = quote.totalAmount;
    }

    return {
      id: room.id,
      name: room.name,
      slug: room.slug,
      basePrice: room.basePrice,
      occupancy,
      prices,
      overrides: room.priceOverrides.map((item) => ({
        id: item.id,
        date: toDateKey(item.date),
        customPrice: item.customPrice,
        note: item.note,
      })),
      icalFeeds: room.icalFeeds.map((feed) => ({
        id: feed.id,
        otaName: feed.otaName,
        importUrl: feed.importUrl,
        lastSyncedAt: feed.lastSyncedAt,
        lastError: feed.lastError,
      })),
    };
  });

    return NextResponse.json({
      month: `${year}-${String(month + 1).padStart(2, "0")}`,
      days,
      rooms: payload,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load calendar";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
