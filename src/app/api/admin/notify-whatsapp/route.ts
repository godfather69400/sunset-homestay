import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { reservationRooms, summarizeReservation } from "@/lib/reservation";
import { notifyPaidBooking } from "@/lib/notify";

export const runtime = "nodejs";

const schema = z.object({ id: z.string().min(1) });

export async function POST(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Booking id required" }, { status: 400 });
  }

  const booking = await prisma.booking.findUnique({
    where: { id: parsed.data.id },
    include: { room: true },
  });
  if (!booking) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  if (!booking.blocksInventory || booking.paymentStatus !== "PAID") return NextResponse.json({ error: "Only confirmed reservations can be notified." }, { status: 409 });
  const { whatsapp, email } = await notifyPaidBooking(summarizeReservation(await reservationRooms(booking)));

  if (!whatsapp.sent) {
    return NextResponse.json(
      {
        error: whatsapp.error ?? "WhatsApp send failed",
        emailSent: email.sent,
        emailSkipped: email.skipped,
        emailError: email.error,
      },
      { status: 502 },
    );
  }

  return NextResponse.json({
    ok: true,
    warning: [whatsapp.error, email.skipped ? null : email.error].filter(Boolean).join(" | ") || undefined,
    emailSent: email.sent,
    emailSkipped: email.skipped,
  });
}
