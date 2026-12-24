import { notFound } from "next/navigation";
import { getRoomBySlug } from "@/lib/rooms";
import { RoomDetail } from "@/components/rooms/RoomDetail";
import { parseDateKey } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function RoomPage({ params, searchParams }: { params: { slug: string }; searchParams: { checkIn?: string; checkOut?: string; guests?: string } }) {
  const room = await getRoomBySlug(params.slug);
  if (!room) notFound();
  const checkIn = searchParams.checkIn && parseDateKey(searchParams.checkIn) ? searchParams.checkIn : undefined;
  const checkOut = searchParams.checkOut && parseDateKey(searchParams.checkOut) ? searchParams.checkOut : undefined;
  const guests = Number(searchParams.guests);
  return <RoomDetail room={room} initialDates={{ checkIn, checkOut }} initialGuests={Number.isInteger(guests) && guests > 0 && guests <= 100 ? guests : undefined} />;
}
