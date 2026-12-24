import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingCancelSchema } from "@/lib/validations";
import { getCancellationPolicy } from "@/lib/settings";
import { computeCancellationRefund } from "@/lib/pricing";
import { normalizePhone, toDateKey, todayKeyIst } from "@/lib/utils";
import { requestReservationRefund } from "@/lib/refunds";
import { formatCancellationMessage, formatOwnerCancellationMessage, ownerWhatsAppNumber, sendWhatsApp } from "@/lib/whatsapp";
import { notifyCancelledBooking } from "@/lib/notify";
import { reservationRooms, reservationWhere, summarizeReservation } from "@/lib/reservation";
import { withRoomLocks } from "@/lib/inventory";
import { recordCalendarOperation } from "@/lib/calendar-operations";
import { acquireOperatingModeLock } from "@/lib/operating-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const parsed = bookingCancelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your booking ID and phone number." }, { status: 400 });
  const booking = await prisma.booking.findFirst({
    where: { bookingNumber: parsed.data.bookingNumber.toUpperCase(), source: "DIRECT" },
  });
  if (!booking || normalizePhone(booking.guestPhone) !== normalizePhone(parsed.data.guestPhone)) {
    return NextResponse.json({ error: "We couldn't find a booking with that ID and phone number." }, { status: 404 });
  }
  const rows = await reservationRooms(booking);
  const policy = await getCancellationPolicy();
  const where = reservationWhere(booking);
  const result = await withRoomLocks(rows.map(row => row.roomId), async tx => {
    await acquireOperatingModeLock(tx);
    const current = await tx.booking.findMany({ where, include: { room: { select: { name: true } } } });
    const summary = summarizeReservation(current);
    if (current.every(row => row.paymentStatus === "CANCELLED")) return { summary, alreadyCancelled: true, error: null };
    if (parsed.data.releaseOnly && current.some(row => row.paymentStatus === "PAID")) return { summary, alreadyCancelled: false, error: "Payment is already confirmed. Manage your reservation to cancel." };
    if (!parsed.data.releaseOnly && (current.some(row => row.paymentStatus === "FAILED") || (summary.paymentStatus === "PAID" && toDateKey(summary.checkIn) <= todayKeyIst()))) {
      return { summary, alreadyCancelled: false, error: "This reservation cannot be cancelled online. Please contact the homestay." };
    }
    const refundAmount = summary.paymentStatus === "PAID" ? computeCancellationRefund(summary.depositAmount, summary.checkIn, policy).refundAmount : 0;
    const refundStatus = refundAmount ? "PENDING" : "NONE";
    for (const row of current) {
      if (row.paymentStatus === "PAID" && row.blocksInventory) {
        await recordCalendarOperation(tx, {
          roomId: row.roomId,
          checkIn: row.checkIn,
          checkOut: row.checkOut,
          action: "UNBLOCKED",
          origin: "GUEST_CANCELLATION",
          publishToOtas: true,
        });
      }
    }
    await tx.booking.updateMany({ where, data: { paymentStatus: "CANCELLED", cancelledAt: new Date(), cancelledBy: "GUEST", refundAmount: 0 } });
    await tx.booking.update({ where: { id: summary.id }, data: { refundAmount, refundStatus } });
    return { summary: { ...summary, refundAmount, refundStatus }, alreadyCancelled: false, error: null };
  });
  if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
  const summary = result.summary;
  if (result.alreadyCancelled) return NextResponse.json({ ok: true, refundAmount: summary.refundAmount, refundedAutomatically: ["INITIATED", "PROCESSED"].includes(summary.refundStatus ?? ""), refundStatus: summary.refundStatus, paymentStatus: "CANCELLED" });
  const refundStatus = summary.refundAmount > 0
    ? await requestReservationRefund(summary)
    : summary.refundStatus;
  const message = { ...summary, refundedAutomatically: refundStatus === "INITIATED" || refundStatus === "PROCESSED" };
  if (parsed.data.releaseOnly) return NextResponse.json({ ok: true, paymentStatus: "CANCELLED" });
  await Promise.allSettled([
    sendWhatsApp(normalizePhone(summary.guestPhone), formatCancellationMessage(message)),
    sendWhatsApp(ownerWhatsAppNumber(), formatOwnerCancellationMessage(message)),
    notifyCancelledBooking(message),
  ]);
  return NextResponse.json({ ok: true, refundAmount: summary.refundAmount, refundedAutomatically: message.refundedAutomatically, refundStatus, paymentStatus: "CANCELLED" });
}
