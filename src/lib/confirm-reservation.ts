import { prisma } from "./prisma";
import { findRoomConflict, withRoomLocks } from "./inventory";
import { reservationWhere, summarizeReservation } from "./reservation";
import { notifyPaidBooking, notifyCancelledBooking } from "./notify";
import { notifyFailure } from "./alerts";
import { requestReservationRefund } from "./refunds";
import { formatCancellationMessage, sendWhatsApp } from "./whatsapp";

export async function confirmReservation(orderId?: string, paymentId?: string) {
  if (!orderId && !paymentId) return null;
  const booking = await prisma.booking.findFirst({
    where: { OR: [...(orderId ? [{ razorpayOrderId: orderId }] : []), ...(paymentId ? [{ razorpayPaymentId: paymentId }] : [])] },
  });
  if (!booking) return null;
  const where = reservationWhere(booking);
  const rows = await prisma.booking.findMany({ where });
  const result = await withRoomLocks(rows.map(row => row.roomId), async tx => {
    const current = await tx.booking.findMany({ where, include: { room: { select: { name: true } } } });
    const lead = summarizeReservation(current);
    const wasPaid = current.every(row => row.paymentStatus === "PAID");
    const cancelled = current.some(row => row.paymentStatus === "CANCELLED");
    const conflicts: string[] = [];
    if (!wasPaid && !cancelled) {
      for (const row of current) {
        const conflict = await findRoomConflict(tx, row.roomId, row.checkIn, row.checkOut, row.id);
        if (conflict) conflicts.push(conflict.bookingNumber);
      }
    }

    // A payment that reaches us after the checkout was released, expired and
    // resold, or conflicted with an OTA reservation must not resell those rooms.
    if (cancelled || conflicts.length) {
      const unchargedCancellation = !lead.razorpayPaymentId && (!lead.refundStatus || lead.refundStatus === "NONE" || lead.refundStatus === "PENDING");
      const refundAmount = conflicts.length || unchargedCancellation ? lead.depositAmount : lead.refundAmount;
      const claimRefund = Boolean(paymentId && !lead.razorpayPaymentId && (conflicts.length || unchargedCancellation) && refundAmount > 0);
      if (conflicts.length) {
        await tx.booking.updateMany({ where, data: { paymentStatus: "CANCELLED", cancelledAt: new Date(), cancelledBy: "SYSTEM" } });
      }
      if (conflicts.length || (cancelled && unchargedCancellation && paymentId)) {
        await tx.booking.update({ where: { id: lead.id }, data: {
          razorpayPaymentId: paymentId ?? lead.razorpayPaymentId,
          refundAmount,
          refundStatus: refundAmount > 0 ? "PENDING" : "NONE",
        } });
      }
      return {
        booking: { ...lead, paymentStatus: "CANCELLED" as const, refundAmount, razorpayPaymentId: paymentId ?? lead.razorpayPaymentId },
        wasPaid, claimRefund, conflicts,
      };
    }

    if (!wasPaid) await tx.booking.updateMany({ where, data: { paymentStatus: "PAID" } });
    if (paymentId && !lead.razorpayPaymentId) await tx.booking.update({ where: { id: lead.id }, data: { razorpayPaymentId: paymentId } });
    return { booking: { ...lead, paymentStatus: "PAID" as const }, wasPaid, claimRefund: false, conflicts };
  });
  if (result.booking.paymentStatus === "CANCELLED") {
    if (result.claimRefund) {
      const status = await requestReservationRefund(result.booking);
      const message = { ...result.booking, refundedAutomatically: status === "INITIATED" || status === "PROCESSED" };
      await Promise.allSettled([
        sendWhatsApp(result.booking.guestPhone, formatCancellationMessage(message)),
        notifyCancelledBooking(message),
      ]);
      notifyFailure("Late payment refund", `${result.booking.bookingNumber}: refund INR ${result.booking.refundAmount}, status ${status}.`).catch(() => {});
    } else if (result.conflicts.length) {
      notifyFailure("Reservation unavailable at payment", `${result.booking.bookingNumber} overlaps ${result.conflicts.join(", ")}. Awaiting payment details for refund.`).catch(() => {});
    }
  } else if (!result.wasPaid) {
    await notifyPaidBooking(result.booking);
  }
  return result.booking;
}
