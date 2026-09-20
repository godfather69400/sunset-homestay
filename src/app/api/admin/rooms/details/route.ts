import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { roomDetailsSchema } from "@/lib/validations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Updates the guest-facing description, bed type, guest count, view and
// amenities for one room. Kept separate from /api/admin/rooms (base rate)
// so each endpoint has one unambiguous purpose.
export async function PATCH(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = roomDetailsSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { roomId, name, description, bedType, maxGuests, viewType, amenities } = parsed.data;
  const room = await prisma.room.update({
    where: { id: roomId },
    data: {
      detailsCustomized: true,
      ...(name ? { name } : {}),
      ...(description ? { description } : {}),
      ...(bedType ? { bedType } : {}),
      ...(typeof maxGuests === "number" ? { maxGuests } : {}),
      ...(viewType ? { viewType } : {}),
      ...(amenities ? { amenities } : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    room: {
      id: room.id,
      name: room.name,
      description: room.description,
      bedType: room.bedType,
      maxGuests: room.maxGuests,
      viewType: room.viewType,
      amenities: room.amenities,
    },
  });
}
