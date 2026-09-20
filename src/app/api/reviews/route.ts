import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PROPERTY } from "@/lib/constants";
import { reviewCreateSchema } from "@/lib/validations";
import { displayGuestName, normalizePhone, todayKeyIst, toDateKey } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const reviews = await prisma.review.findMany({
      where: { published: true },
      orderBy: { createdAt: "desc" },
      take: 24,
      select: {
        id: true,
        rating: true,
        comment: true,
        guestName: true,
        roomName: true,
        createdAt: true,
      },
    });

    const aggregate = await prisma.review.aggregate({
      where: { published: true },
      _avg: { rating: true },
      _count: { _all: true },
    });

    return NextResponse.json({
      googleUrl: PROPERTY.googleListingUrl,
      average: aggregate._avg.rating ? Math.round(aggregate._avg.rating * 10) / 10 : null,
      count: aggregate._count._all,
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        guestName: displayGuestName(review.guestName),
        roomName: review.roomName,
        createdAt: toDateKey(review.createdAt),
      })),
    });
  } catch (error) {
    console.warn("Could not load reviews", error);
    return NextResponse.json({
      googleUrl: PROPERTY.googleListingUrl,
      average: null,
      count: 0,
      reviews: [],
    });
  }
}

export async function POST(request: Request) {
  const parsed = reviewCreateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a rating and a short comment." }, { status: 400 });
  }

  const { bookingNumber, guestPhone, rating, comment } = parsed.data;
  const booking = await prisma.booking.findFirst({
    where: { bookingNumber: bookingNumber.trim().toUpperCase(), source: "DIRECT" },
    include: { room: { select: { name: true } }, review: true },
  });

  const phoneDigits = normalizePhone(guestPhone).replace(/\D/g, "").slice(-10);
  if (!booking || normalizePhone(booking.guestPhone).replace(/\D/g, "").slice(-10) !== phoneDigits) {
    return NextResponse.json(
      { error: "We couldn't find a booking with that ID and phone number." },
      { status: 404 },
    );
  }

  if (booking.paymentStatus !== "PAID") {
    return NextResponse.json({ error: "Only confirmed paid stays can leave a review." }, { status: 400 });
  }
  if (toDateKey(booking.checkOut) > todayKeyIst()) {
    return NextResponse.json({ error: "You can rate us after checkout." }, { status: 400 });
  }
  if (booking.review) {
    return NextResponse.json({ error: "This stay already has a review." }, { status: 400 });
  }

  const review = await prisma.review.create({
    data: {
      bookingId: booking.id,
      rating,
      comment,
      guestName: booking.guestName,
      roomName: booking.room.name,
    },
  });

  return NextResponse.json({ ok: true, id: review.id, rating: review.rating });
}
