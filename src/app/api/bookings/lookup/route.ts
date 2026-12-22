import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bookingLookupSchema } from "@/lib/validations";
import { getCancellationPolicy } from "@/lib/settings";
import { computeCancellationRefund } from "@/lib/pricing";
import { reservationRooms, summarizeReservation } from "@/lib/reservation";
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

  booking = summarizeReservation(await reservationRooms(booking));
  const identityConfirmed = Boolean(bookingNumber && phone);
  const policy = await getCancellationPolicy();
  const amountPaid = booking.depositAmount;
  const refundPreview =
    booking.paymentStatus === "PAID" && toDateKey(booking.checkIn) > todayKeyIst()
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
      bookingNumber: identityConfirmed ? booking.bookingNumber : bookingNumber ?? "",
      guestPhone: identityConfirmed ? normalizePhone(booking.guestPhone) : phone ?? "",
      roomName: booking.roomName,
      rooms: booking.rooms,
      refundStatus: booking.refundStatus,
      checkIn: toDateKey(booking.checkIn),
      checkOut: toDateKey(booking.checkOut),
      guestCount: booking.guestCount,
      totalAmount: booking.totalAmount,
      depositAmount: booking.paymentStatus === "PENDING" || booking.paymentStatus === "FAILED" ? 0 : booking.depositAmount,
      balanceDue: booking.balanceDue,
      paymentStatus: booking.paymentStatus,
      cancelledAt: booking.cancelledAt,
      refundAmount: booking.refundAmount,
    },
    identityConfirmed,
    policy,
    refundPreview,
    canCancel:
      identityConfirmed && (booking.paymentStatus === "PENDING" || (booking.paymentStatus === "PAID" && toDateKey(booking.checkIn) > todayKeyIst())),
    canReview: identityConfirmed && stayCompleted && !existingReview,
    existingReview,
  });
}
