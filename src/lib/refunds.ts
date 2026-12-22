import { prisma } from "./prisma";
import { getRazorpay, rupeesToPaise } from "./razorpay";
import { notifyFailure } from "./alerts";

// Caller has atomically claimed the refund by storing PENDING before calling the gateway.
export async function requestReservationRefund(input: {
  id: string; bookingNumber: string; refundAmount: number; razorpayPaymentId: string | null;
}) {
  try {
    if (!input.razorpayPaymentId) throw new Error("No online payment ID");
    const refund = await getRazorpay().payments.refund(input.razorpayPaymentId, {
      amount: rupeesToPaise(input.refundAmount), speed: "normal",
    });
    const status = refund.status === "processed" ? "PROCESSED" : refund.status === "failed" ? "MANUAL" : "INITIATED";
    await prisma.booking.updateMany({ where: { id: input.id, refundStatus: "PENDING" }, data: { refundStatus: status, razorpayRefundId: refund.id } });
    if (status === "MANUAL") notifyFailure("Refund failed", `${input.bookingNumber}: review refund ${refund.id} in Razorpay.`).catch(() => {});
  } catch (error) {
    await prisma.booking.updateMany({ where: { id: input.id, refundStatus: "PENDING" }, data: { refundStatus: "MANUAL" } });
    notifyFailure("Refund needs review", `${input.bookingNumber}: refund INR ${input.refundAmount}. Verify gateway status before sending money manually. ${String(error)}`).catch(() => {});
  }
  const updated = await prisma.booking.findUniqueOrThrow({ where: { id: input.id }, select: { refundStatus: true } });
  return updated.refundStatus;
}
