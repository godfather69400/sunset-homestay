import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingLookupSchema } from "@/lib/validations";
import { getCancellationPolicy } from "@/lib/settings";
import { computeCancellationRefund } from "@/lib/pricing";
import { normalizePhone, toDateKey, todayKeyIst } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public — lets a guest pull up their own direct booking with their booking
// ID, the phone number they booked with, or both. No admin session required.
// If both are given they must agree, so a stranger who only knows one of the
// two still can't pull up someone else's booking by guessing the other.
export async function POST(request: Request) {
  const parsed = bookingLookupSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter your booking ID or the phone number you booked with." },
      { status: 400 },
    );
  }

  const { bookingNumber, guestPhone } = parsed.data;
  const phone = guestPhone ? normalizePhone(guestPhone) : undefined;

  let booking = null;
  if (bookingNumber) {
    booking = await prisma.booking.findFirst({
      where: { bookingNumber: bookingNumber.toUpperCase(), source: "DIRECT" },
      include: { room: { select: { name: true, slug: true } } },
    });
    if (booking && phone && normalizePhone(booking.guestPhone) !== phone) {
      booking = null; // ID is real, but the phone given doesn't match it.
    }
  } else if (phone) {
    booking = await prisma.booking.findFirst({
      where: { guestPhone: phone, source: "DIRECT" },
      orderBy: { createdAt: "desc" },
      include: { room: { select: { name: true, slug: true } } },
    });
  }

  if (!booking) {
    return NextResponse.json(
      { error: "We couldn't find a booking with those details." },
      { status: 404 },
    );
  }

  const policy = await getCancellationPolicy();
  const amountPaid = booking.depositAmount || booking.totalAmount;
  const refundPreview =
    booking.paymentStatus === "PAID"
      ? computeCancellationRefund(amountPaid, booking.checkIn, policy)
      : null;

  const stayCompleted =
    booking.paymentStatus === "PAID" && toDateKey(booking.checkOut) <= todayKeyIst();
  let existingReview: { rating: number; comment: string } | null = null;
  try {
    existingReview = await prisma.review.findUnique({
      where: { bookingId: booking.id },
      select: { rating: true, comment: true },
    });
  } catch (error) {
    console.warn("Could not load review for booking lookup", error);
  }

  return NextResponse.json({
    booking: {
      bookingNumber: booking.bookingNumber,
      guestPhone: normalizePhone(booking.guestPhone),
      roomName: booking.room.name,
      checkIn: toDateKey(booking.checkIn),
      checkOut: toDateKey(booking.checkOut),
      guestCount: booking.guestCount,
      totalAmount: booking.totalAmount,
      depositAmount: booking.depositAmount,
      balanceDue: booking.balanceDue,
      paymentStatus: booking.paymentStatus,
      cancelledAt: booking.cancelledAt,
      refundAmount: booking.refundAmount,
    },
    policy,
    refundPreview,
    canCancel:
      (booking.paymentStatus === "PAID" || booking.paymentStatus === "PENDING") &&
      toDateKey(booking.checkIn) > todayKeyIst(),
    canReview: stayCompleted && !existingReview,
    existingReview,
  });
}
