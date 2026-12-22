import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { confirmReservation } from "@/lib/confirm-reservation";
import { notifyFailure } from "@/lib/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifyWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature");

  if (!verifyWebhookSignature(rawBody, signature)) {
    // Only alert when a signature header was actually present but didn't
    // match — that suggests a real misconfiguration, not random bot traffic.
    if (signature) {
      notifyFailure(
        "Razorpay webhook signature mismatch",
        "A webhook call had a signature that didn't match — check RAZORPAY_WEBHOOK_SECRET matches the one saved in Razorpay's dashboard webhook settings.",
      ).catch(() => {});
    }
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  try {
    const payload = JSON.parse(rawBody) as {
      event?: string;
      payload?: {
        payment?: { entity?: { id?: string; order_id?: string; status?: string } };
        order?: { entity?: { id?: string; status?: string } };
        refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
      };
    };

    const event = payload.event ?? "";
    const payment = payload.payload?.payment?.entity;
    const order = payload.payload?.order?.entity;

    if (event === "payment.captured" || event === "order.paid") {
      await confirmReservation(payment?.order_id ?? order?.id, payment?.id);
    }

    // Checkout may retry a failed payment on the same order. Keep its short
    // reservation hold until dismissal or the ordinary pending timeout.
    const refund = payload.payload?.refund?.entity;
    if (refund?.id && refund.payment_id && (event === "refund.processed" || event === "refund.failed")) {
      const booking = await prisma.booking.findFirst({ where: {
        razorpayPaymentId: refund.payment_id, paymentStatus: "CANCELLED", refundAmount: { gt: 0 },
      } });
      if (booking && refund.amount === booking.refundAmount! * 100 &&
          (!booking.razorpayRefundId || booking.razorpayRefundId === refund.id)) {
        const status = event === "refund.processed" ? "PROCESSED" : "MANUAL";
        const updated = await prisma.booking.updateMany({ where: { id: booking.id, AND: [{ OR: [{ refundStatus: { not: "PROCESSED" } }, { refundStatus: null }] }, { OR: [{ refundStatus: { not: status } }, { refundStatus: null }, { razorpayRefundId: null }] }] }, data: {
          refundStatus: status, razorpayRefundId: refund.id,
        } });
        if (status === "MANUAL" && updated.count) notifyFailure("Refund failed", `${booking.bookingNumber}: check refund ${refund.id} in Razorpay.`).catch(() => {});
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook processing failed";
    console.error("razorpay webhook failed", error);
    notifyFailure("Razorpay webhook error", message).catch(() => {});
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
