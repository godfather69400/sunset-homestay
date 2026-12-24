import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { adminInvoiceSchema, bookingUpdateSchema } from "@/lib/validations";
import { refreshStaleCalendars } from "@/lib/ical";
import { findRoomConflict, withRoomLock, withRoomLocks } from "@/lib/inventory";
import { reservationWhere, summarizeReservation } from "@/lib/reservation";
import { generateBookingNumber, normalizePhone, parseDateKey, toDateKey } from "@/lib/utils";
import { recordCalendarOperation } from "@/lib/calendar-operations";
import { acquireOperatingModeLock } from "@/lib/operating-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100);
    const search = query ? { OR: [
      { bookingNumber: { contains: query, mode: "insensitive" as const } },
      { guestName: { contains: query, mode: "insensitive" as const } },
      { guestPhone: { contains: query } },
      { guestEmail: { contains: query, mode: "insensitive" as const } },
    ] } : {};
    const [direct, invoiced, manualBlocks] = await Promise.all([
      prisma.booking.findMany({
        where: { source: "DIRECT", invoiceIssuedAt: null, ...search },
        include: { room: { select: { name: true, slug: true } } },
        orderBy: { createdAt: "desc" }, take: 120,
      }),
      prisma.booking.findMany({
        where: { invoiceIssuedAt: { not: null }, ...search },
        include: { room: { select: { name: true, slug: true } } },
        orderBy: { invoiceIssuedAt: "desc" }, take: 120,
      }),
      prisma.booking.findMany({
        where: { source: "MANUAL", totalAmount: { gt: 0 }, invoiceIssuedAt: null, ...search },
        include: { room: { select: { name: true, slug: true } } },
        orderBy: { createdAt: "desc" }, take: 120,
      }),
    ]);
    return NextResponse.json({
      bookings: [...direct, ...invoiced, ...manualBlocks]
        .sort((a, b) => (b.invoiceIssuedAt ?? b.createdAt).getTime() - (a.invoiceIssuedAt ?? a.createdAt).getTime())
        .slice(0, 120)
        .map((booking) => ({
          id: booking.id,
          bookingNumber: booking.bookingNumber,
          groupRef: booking.groupRef,
          refundStatus: booking.refundStatus,
          guestName: booking.guestName,
          guestPhone: booking.guestPhone,
          guestEmail: booking.guestEmail,
          guestCount: booking.guestCount,
          checkIn: toDateKey(booking.checkIn),
          checkOut: toDateKey(booking.checkOut),
          totalAmount: booking.totalAmount,
          depositAmount: booking.depositAmount,
          balanceDue: booking.balanceDue,
          paymentStatus: booking.paymentStatus,
          source: booking.source,
          razorpayOrderId: booking.razorpayOrderId,
          razorpayPaymentId: booking.razorpayPaymentId,
          notes: booking.notes,
          whatsappSentAt: booking.whatsappSentAt,
          whatsappError: booking.whatsappError,
          emailSentAt: booking.emailSentAt,
          emailError: booking.emailError,
          cancelledAt: booking.cancelledAt,
          cancelledBy: booking.cancelledBy,
          refundAmount: booking.refundAmount,
          createdAt: booking.createdAt,
          invoiceIssuedAt: booking.invoiceIssuedAt,
          blocksInventory: booking.blocksInventory,
          roomName: booking.room.name,
          roomSlug: booking.room.slug,
        })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load bookings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = bookingUpdateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { id, ...data } = parsed.data;
  const existing = await prisma.booking.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  if (existing.source.startsWith("ICAL_")) return NextResponse.json({ error: "This reservation is managed by its originating OTA. Make changes there, then synchronize calendars." }, { status: 409 });
  const members = await prisma.booking.findMany({ where: reservationWhere(existing) });
  if (data.blockInvoiceCalendar) {
    try {
      await refreshStaleCalendars(existing.roomId);
      const reserved = await withRoomLock(existing.roomId, async tx => {
        await acquireOperatingModeLock(tx);
        const current = await tx.booking.findUniqueOrThrow({ where: { id } });
        if (!current.invoiceIssuedAt || current.source !== "MANUAL" || current.paymentStatus !== "PAID") throw new InvoiceConflict("Only an active manual invoice can reserve dates.");
        if (current.blocksInventory) return current;
        const room = await tx.room.findUnique({ where: { id: current.roomId } });
        if (!room?.isActive || current.guestCount > room.maxGuests) throw new InvoiceConflict("Room unavailable or guest capacity exceeded.");
        if (data.replaceManualBlocks) {
          const replacedBlocks = await tx.booking.findMany({ where: {
            roomId: current.roomId, source: "MANUAL", paymentStatus: "PAID", blocksInventory: true, totalAmount: 0, invoiceIssuedAt: null,
            checkIn: { gte: current.checkIn }, checkOut: { lte: current.checkOut },
          } });
          for (const block of replacedBlocks) {
            await recordCalendarOperation(tx, {
              roomId: block.roomId,
              checkIn: block.checkIn,
              checkOut: block.checkOut,
              action: "UNBLOCKED",
              origin: "OWNER_BLOCK",
            });
          }
          await tx.booking.updateMany({ where: {
            id: { in: replacedBlocks.map(block => block.id) },
          }, data: { paymentStatus: "CANCELLED", cancelledAt: new Date(), cancelledBy: "ADMIN" } });
        }
        const conflict = await findRoomConflict(tx, current.roomId, current.checkIn, current.checkOut, current.id);
        if (conflict) throw new InvoiceConflict(`Dates overlap booking ${conflict.bookingNumber}. Invoice is saved; the calendar has not been blocked.`);
        const blocked = await tx.booking.update({ where: { id }, data: { blocksInventory: true } });
        await recordCalendarOperation(tx, {
          roomId: current.roomId,
          checkIn: current.checkIn,
          checkOut: current.checkOut,
          action: "BLOCKED",
          origin: "OWNER_BLOCK",
        });
        return blocked;
      });
      return NextResponse.json({ ok: true, booking: reserved });
    } catch (error) {
      if (error instanceof InvoiceConflict) return NextResponse.json({ error: error.message }, { status: 409 });
      return NextResponse.json({ error: "Could not block the calendar. The invoice remains saved." }, { status: 500 });
    }
  }
  const booking = await withRoomLocks(members.map(member => member.roomId), async (tx) => {
    await acquireOperatingModeLock(tx);
    const current = await tx.booking.findUniqueOrThrow({ where: { id } });
    if (current.source.startsWith("ICAL_")) return null;
    if (current.invoiceIssuedAt && data.paymentStatus === "PENDING") return null;
    if (data.manualRefundAmount !== undefined) {
      const group = await tx.booking.findMany({ where: reservationWhere(current), include: { room: { select: { name: true } } } });
      const summary = summarizeReservation(group);
      if (summary.paymentStatus !== "CANCELLED" || summary.refundStatus !== "MANUAL" ||
          data.manualRefundAmount > summary.depositAmount || (summary.refundAmount > 0 && summary.refundAmount !== data.manualRefundAmount)) return null;
      return tx.booking.update({ where: { id: summary.id }, data: { refundAmount: data.manualRefundAmount, refundStatus: "PROCESSED" } });
    }
    if (data.issueInvoice && !current.invoiceIssuedAt && (current.paymentStatus !== "PAID" || (current.source === "MANUAL" && current.totalAmount === 0))) return null;
    if (current.groupRef && (data.depositAmount !== undefined || data.totalAmount !== undefined || data.guestName || data.guestPhone || data.razorpayPaymentId)) return null;
    if (data.depositAmount !== undefined && current.razorpayPaymentId) return null;
    const total = data.totalAmount ?? current.totalAmount;
    const paid = data.depositAmount ?? current.depositAmount;
    if (paid > total) return null;
    if (current.blocksInventory && (data.paymentStatus === "PAID" || data.paymentStatus === "PENDING")) {
      if (current.source === "DIRECT" && current.paymentStatus === "CANCELLED" && members.some(member => member.refundStatus && member.refundStatus !== "NONE")) return null;
      for (const member of members) {
        const conflict = await findRoomConflict(tx, member.roomId, member.checkIn, member.checkOut, member.id);
        if (conflict) return null;
      }
    }
    if (data.paymentStatus === "CANCELLED" && current.source === "DIRECT" && current.paymentStatus === "PAID") {
      const group = await tx.booking.findMany({ where: reservationWhere(current), include: { room: { select: { name: true } } } });
      const summary = summarizeReservation(group);
      // Owner cancellation has historically been a manual refund operation.
      // Flag the captured payment for review without initiating a second refund.
      if (summary.depositAmount > 0 && !summary.refundStatus) await tx.booking.update({ where: { id: summary.id }, data: { refundStatus: "MANUAL" } });
    }
    if (data.paymentStatus === "CANCELLED") {
      const affected = current.groupRef
        ? await tx.booking.findMany({ where: reservationWhere(current) })
        : [current];
      for (const row of affected) {
        if (row.paymentStatus === "PAID" && row.blocksInventory) {
          await recordCalendarOperation(tx, {
            roomId: row.roomId,
            checkIn: row.checkIn,
            checkOut: row.checkOut,
            action: "UNBLOCKED",
            origin: row.source === "MANUAL" ? "OWNER_BLOCK" : "OWNER_CANCELLATION",
            publishToOtas: row.source === "DIRECT",
          });
        }
      }
    }
    if (data.paymentStatus === "PAID" && current.paymentStatus !== "PAID") {
      const affected = current.groupRef
        ? await tx.booking.findMany({ where: reservationWhere(current) })
        : [current];
      for (const row of affected) {
        if (row.paymentStatus !== "PAID" && row.blocksInventory) {
          await recordCalendarOperation(tx, {
            roomId: row.roomId,
            checkIn: row.checkIn,
            checkOut: row.checkOut,
            action: "BLOCKED",
            origin: row.source === "MANUAL" ? "OWNER_BLOCK" : "WEBSITE_BOOKING",
            publishToOtas: row.source === "DIRECT",
          });
        }
      }
    }
    if (data.paymentStatus && current.groupRef) {
      await tx.booking.updateMany({ where: reservationWhere(current), data: { paymentStatus: data.paymentStatus, cancelledAt: data.paymentStatus === "CANCELLED" ? new Date() : null, cancelledBy: data.paymentStatus === "CANCELLED" ? "ADMIN" : null } });
    }
    return tx.booking.update({
      where: { id },
      data: {
        ...(data.paymentStatus ? { paymentStatus: data.paymentStatus,
          cancelledAt: data.paymentStatus === "CANCELLED" ? new Date() : null,
          cancelledBy: data.paymentStatus === "CANCELLED" ? "ADMIN" : null } : {}),
        ...(data.issueInvoice && !current.invoiceIssuedAt ? { invoiceIssuedAt: new Date() } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.razorpayPaymentId ? { razorpayPaymentId: data.razorpayPaymentId } : {}),
        ...(data.totalAmount !== undefined || data.depositAmount !== undefined ? { totalAmount: total, depositAmount: paid, balanceDue: total - paid } : {}),
        ...(data.guestName ? { guestName: data.guestName } : {}),
        ...(data.guestPhone ? { guestPhone: data.guestPhone } : {}),
      },
    });
  });
  if (!booking) return NextResponse.json({ error: "Room already occupied or invalid payment amount" }, { status: 409 });
  return NextResponse.json({ ok: true, booking });
}

class InvoiceConflict extends Error {}

export async function POST(request: Request) {
  if (!(await isAdminSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = adminInvoiceSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const data = parsed.data;
  const checkIn = parseDateKey(data.checkIn);
  const checkOut = parseDateKey(data.checkOut);
  if (!checkIn || !checkOut || checkOut <= checkIn) {
    return NextResponse.json({ error: "Check-out must follow a valid check-in date." }, { status: 400 });
  }
  try {
    if (data.existingReservation) await refreshStaleCalendars(data.roomId);
    return await withRoomLock(data.roomId, async (tx) => {
      const room = await tx.room.findUnique({ where: { id: data.roomId } });
      if (!room || !room.isActive) return NextResponse.json({ error: "Room unavailable" }, { status: 404 });
      if (data.guestCount > room.maxGuests) return NextResponse.json({ error: `Room sleeps up to ${room.maxGuests} guests` }, { status: 400 });
      const invoiceData = {
        guestName: data.guestName, guestPhone: data.guestPhone ? normalizePhone(data.guestPhone) : "",
        guestEmail: data.guestEmail, guestCount: data.guestCount, totalAmount: data.totalAmount,
        depositAmount: data.depositAmount, balanceDue: data.totalAmount - data.depositAmount,
        invoiceIssuedAt: new Date(),
      };
      if (data.existingReservation) {
        const matches = await tx.booking.findMany({ where: {
          roomId: room.id, checkIn, checkOut, OR: [{ source: { not: "MANUAL" } }, { source: "MANUAL", totalAmount: { gt: 0 } }],
          paymentStatus: "PAID", blocksInventory: true, invoiceIssuedAt: null,
        } });
        if (matches.length !== 1) return NextResponse.json({ error: "Expected exactly one confirmed reservation with these stay dates and no invoice." }, { status: 409 });
        if (matches[0].source.startsWith("ICAL_")) return NextResponse.json({ error: "Imported OTA reservations are read-only. Generate a separate invoice instead." }, { status: 409 });
        if (matches[0].groupRef) return NextResponse.json({ error: "Issue an invoice from the existing group booking row." }, { status: 409 });
        if (matches[0].razorpayPaymentId && (matches[0].totalAmount !== data.totalAmount || matches[0].depositAmount !== data.depositAmount)) {
          return NextResponse.json({ error: "Invoice amounts must match the existing online payment record." }, { status: 409 });
        }
        const booking = await tx.booking.update({ where: { id: matches[0].id }, data: {
          ...invoiceData,
          ...(matches[0].source === "DIRECT" ? {
            guestName: matches[0].guestName, guestPhone: matches[0].guestPhone,
            guestEmail: matches[0].guestEmail, guestCount: matches[0].guestCount,
          } : {}),
          notes: [matches[0].notes, data.notes].filter(Boolean).join(" | "),
        } });
        return NextResponse.json({ id: booking.id, blocksInventory: booking.blocksInventory }, { status: 201 });
      }
      const booking = await tx.booking.create({ data: {
        ...invoiceData, roomId: room.id, bookingNumber: generateBookingNumber().replace("SPH", "INV"),
        checkIn, checkOut, source: "MANUAL", paymentStatus: "PAID", blocksInventory: false, notes: data.notes,
      } });
      return NextResponse.json({ id: booking.id, blocksInventory: booking.blocksInventory }, { status: 201 });
    });
  } catch (error) {
    if (error instanceof InvoiceConflict) return NextResponse.json({ error: error.message }, { status: 409 });
    console.error("Invoice creation failed", error);
    return NextResponse.json({ error: "Could not generate invoice. Please try again." }, { status: 500 });
  }
}
