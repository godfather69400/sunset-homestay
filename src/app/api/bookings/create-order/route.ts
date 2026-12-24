import { refreshStaleCalendars } from "@/lib/ical";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findRoomConflict, withRoomLocks } from "@/lib/inventory";
import { parseStayDates } from "@/lib/availability";
import { quoteStay, splitDeposit } from "@/lib/pricing";
import { generateBookingNumber, normalizePhone } from "@/lib/utils";
import { createOrderSchema } from "@/lib/validations";
import { getRazorpay, rupeesToPaise } from "@/lib/razorpay";
import { getDepositPercent } from "@/lib/settings";
import { notifyFailure } from "@/lib/alerts";
import { allocateGuests } from "@/lib/room-allocation";
import { CALENDAR_UNAVAILABLE, feedsReady } from "@/lib/calendar-health";
import {
  acceptsOnlineBookings,
  acquireOperatingModeLock,
  getWebsiteMode,
  modeNotice,
} from "@/lib/operating-mode";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const parsed = createOrderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const input = parsed.data;
  const ids = input.roomIds ?? [input.roomId!];
  if (new Set(ids).size !== ids.length) return NextResponse.json({ error: "Choose distinct rooms." }, { status: 400 });
  try {
    const mode = await getWebsiteMode();
    if (!acceptsOnlineBookings(mode)) {
      return NextResponse.json({ error: modeNotice(mode), mode }, { status: 503 });
    }
    const { checkIn, checkOut } = parseStayDates(input.checkIn, input.checkOut);
    await Promise.all(ids.map(id => refreshStaleCalendars(id)));
    const depositPercent = await getDepositPercent();
    const razorpay = getRazorpay();
    const ref = generateBookingNumber();
    const reserved = await withRoomLocks(ids, async tx => {
      await acquireOperatingModeLock(tx);
      if (!acceptsOnlineBookings(await getWebsiteMode(tx))) return "MODE_PAUSED" as const;
      const feeds = await tx.icalFeed.findMany({ where: { roomId: { in: ids } } });
      if (!feedsReady(feeds)) return "CALENDAR_UNAVAILABLE" as const;
      const rooms = await tx.room.findMany({
        where: { id: { in: ids }, isActive: true },
        include: { priceOverrides: { where: { date: { gte: checkIn, lt: checkOut } } } },
        orderBy: { sortOrder: "asc" },
      });
      if (rooms.length !== ids.length) return null;
      const options = rooms.map(room => ({
        roomId: room.id, name: room.name, maxGuests: room.maxGuests, available: true,
        ...quoteStay(room.basePrice, checkIn, checkOut, room.priceOverrides),
      }));
      const allocation = allocateGuests(options, input.guests);
      if (!allocation) return null;
      for (const room of rooms) if (await findRoomConflict(tx, room.id, checkIn, checkOut)) return null;
      const bookings = [];
      for (const [index, option] of Array.from(options.entries())) {
        const { depositAmount, balanceDue } = splitDeposit(option.totalAmount, depositPercent);
        bookings.push(await tx.booking.create({ data: {
          bookingNumber: index === 0 ? ref : generateBookingNumber(),
          groupRef: rooms.length > 1 ? ref : null,
          roomId: option.roomId,
          guestName: input.guestName.trim(), guestPhone: normalizePhone(input.guestPhone), guestEmail: input.guestEmail,
          guestCount: allocation[index].guests, checkIn, checkOut, totalAmount: option.totalAmount,
          depositAmount, balanceDue, paymentStatus: "PENDING", source: "DIRECT",
        } }));
      }
      return { bookings, rooms, options };
    });
    if (reserved === "MODE_PAUSED") {
      return NextResponse.json({ error: "Online bookings were paused. Please contact the owner.", mode: await getWebsiteMode() }, { status: 503 });
    }
    if (reserved === "CALENDAR_UNAVAILABLE") return NextResponse.json({ error: CALENDAR_UNAVAILABLE }, { status: 503 });
    if (!reserved) return NextResponse.json({ error: "The selected rooms are unavailable or cannot accommodate your group. Please check availability again." }, { status: 409 });
    const bookingIds = reserved.bookings.map(row => row.id);
    const totalAmount = reserved.bookings.reduce((sum, row) => sum + row.totalAmount, 0);
    const depositAmount = reserved.bookings.reduce((sum, row) => sum + row.depositAmount, 0);
    const balanceDue = totalAmount - depositAmount;
    let order;
    try {
      order = await razorpay.orders.create({
        amount: rupeesToPaise(depositAmount), currency: "INR", receipt: ref,
        notes: { bookingId: bookingIds[0], bookingNumber: ref, roomId: ids[0], roomName: reserved.rooms.map(room => room.name).join(" + "), totalAmount, depositAmount, balanceDue },
      });
      await prisma.booking.updateMany({ where: { id: { in: bookingIds } }, data: { razorpayOrderId: order.id } });
    } catch (error) {
      await prisma.booking.updateMany({ where: { id: { in: bookingIds }, paymentStatus: "PENDING" }, data: { paymentStatus: "FAILED" } });
      throw error;
    }
    return NextResponse.json({
      bookingId: bookingIds[0], bookingNumber: ref, amount: depositAmount, totalAmount, balanceDue, depositPercent,
      nights: reserved.options[0].nights, breakdown: reserved.options[0].breakdown,
      razorpayOrderId: order.id, razorpayKeyId: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      room: { id: reserved.rooms[0].id, name: reserved.rooms[0].name, slug: reserved.rooms[0].slug },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create payment order";
    console.error("create-order failed", error);
    notifyFailure("Booking checkout failed", message).catch(() => {});
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
