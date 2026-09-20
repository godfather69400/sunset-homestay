import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { roomRateSchema } from "@/lib/validations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rooms = await prisma.room.findMany({
    where: { isActive: true },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      basePrice: true,
      maxGuests: true,
      bedType: true,
      viewType: true,
      amenities: true,
      images: true,
    },
  });

  return NextResponse.json({ rooms });
}

// Updates only the everyday base rate for a room. Room description / bed
// type / amenities are a separate concern — see /api/admin/rooms/details —
// so this endpoint never has to guess which fields the caller meant to send.
export async function PATCH(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = roomRateSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const room = await prisma.room.update({
    where: { id: parsed.data.roomId },
    data: { basePrice: parsed.data.basePrice, basePriceCustomized: true },
  });

  return NextResponse.json({ ok: true, room: { id: room.id, basePrice: room.basePrice } });
}
