import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reviewModerationSchema } from "@/lib/validations";
import { toDateKey } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const reviews = await prisma.review.findMany({
    orderBy: { createdAt: "desc" },
    take: 80,
    include: {
      booking: { select: { bookingNumber: true, guestPhone: true, checkOut: true } },
    },
  });

  return NextResponse.json({
    reviews: reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      guestName: review.guestName,
      roomName: review.roomName,
      published: review.published,
      createdAt: toDateKey(review.createdAt),
      bookingNumber: review.booking.bookingNumber,
      guestPhone: review.booking.guestPhone,
    })),
  });
}

export async function PATCH(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = reviewModerationSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const review = await prisma.review.update({
    where: { id: parsed.data.id },
    data: { published: parsed.data.published },
  });

  return NextResponse.json({ ok: true, id: review.id, published: review.published });
}
