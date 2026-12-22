import { NextResponse } from "next/server";
import { confirmReservation } from "@/lib/confirm-reservation";
import { notifyFailure } from "@/lib/alerts";
import { createHmac, timingSafeEqual } from "crypto";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const verifySchema = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
});

function verifyPaymentSignature(orderId: string, paymentId: string, signature: string) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const expected = createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    const parsed = verifySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;
    if (!verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
      return NextResponse.json({ error: "Invalid payment signature" }, { status: 400 });
    }

    const updated = await confirmReservation(razorpay_order_id, razorpay_payment_id);
    if (!updated) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    if (updated.paymentStatus === "CANCELLED") return NextResponse.json({ error: "Reservation is no longer available. Check your refund status under Manage booking." }, { status: 409 });

    return NextResponse.json({
      ok: true,
      bookingNumber: updated.bookingNumber,
      paymentStatus: updated.paymentStatus,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Verification failed";
    console.error("payment verify failed", error);
    notifyFailure("Payment verification failed", message).catch(() => {});
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
