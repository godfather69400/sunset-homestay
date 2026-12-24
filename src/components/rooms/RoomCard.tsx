"use client";

import Image from "next/image";
import Link from "next/link";
import { Mountain, Users, BedDouble, Expand } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { GalleryTrigger } from "@/components/rooms/PhotoGallery";
import { formatInr } from "@/lib/utils";
import type { RoomOption } from "@/lib/room-allocation";
import type { PublicRoom } from "@/lib/rooms";
import type { WebsiteOperatingMode } from "@/lib/operating-mode";
import { PROPERTY } from "@/lib/constants";

type RoomCardProps = {
  room: PublicRoom;
  availability?: RoomOption;
  requestedGuests?: number;
  checking?: boolean;
  checkIn?: string;
  checkOut?: string;
  onBook?: (room: PublicRoom) => void;
  websiteMode: WebsiteOperatingMode | null;
};

export function RoomCard({ room, onBook, availability, requestedGuests, checking, checkIn, checkOut, websiteMode }: RoomCardProps) {
  return (
    <article className="overflow-hidden rounded-3xl border bg-card shadow-soft">
      <GalleryTrigger images={room.images} alt={room.name} className="group relative aspect-[16/11] w-full">
        <Image
          src={room.images[0]}
          alt={room.name}
          fill
          className="object-cover transition duration-300 group-hover:scale-[1.03]"
          sizes="(max-width: 768px) 100vw, 50vw"
        />
        <div className="absolute left-4 top-4">
          <Badge className="bg-card/90 backdrop-blur">{room.viewType}</Badge>
        </div>
        <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur">
          <Expand className="h-3.5 w-3.5" /> {room.images.length} photos
        </span>
      </GalleryTrigger>
      <div className="space-y-4 p-5">
        <div>
          <h3 className="font-serif text-2xl leading-tight">{room.name}</h3>
          {availability && <p className={`mt-2 text-sm font-medium ${availability.available ? "text-emerald-700" : "text-rose-700"}`}>{availability.available ? room.maxGuests >= (requestedGuests ?? 1) ? "Available for your group" : "Available as part of a room combination" : "Unavailable for selected dates"}</p>}
          <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{room.description}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <BedDouble className="h-3.5 w-3.5" /> {room.bedType}
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" /> {room.maxGuests} guests
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {room.amenities.slice(0, 4).map((amenity) => (
            <Badge key={amenity} className="bg-muted text-muted-foreground">
              {amenity}
            </Badge>
          ))}
        </div>
        <div className="flex items-end justify-between gap-3 border-t pt-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{availability ? "Stay price" : "From"}</p>
            <p className="font-serif text-2xl">{formatInr(availability?.totalAmount ?? room.basePrice)}</p>
            <p className="text-xs text-muted-foreground">{availability ? "total stay" : "per night"}</p>
          </div>
          <div className="flex flex-col gap-2">
            {websiteMode === "LIVE" ? (
              <Button disabled={checking || Boolean(availability && (!availability.available || room.maxGuests < (requestedGuests ?? 1)))} onClick={() => onBook?.(room)}>
                {checking ? "Checking..." : availability && !availability.available ? "Unavailable" : availability && room.maxGuests < (requestedGuests ?? 1) ? "Choose combination" : "Book now"}
              </Button>
            ) : websiteMode ? (
              <Button asChild>
                <a href={`https://wa.me/${PROPERTY.phoneDigits}`}>Ask owner to book</a>
              </Button>
            ) : (
              <Button disabled>Booking status unavailable</Button>
            )}
            <Button variant="outline" asChild>
              <Link href={`/rooms/${room.slug}${checkIn && checkOut ? `?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&guests=${requestedGuests ?? 2}` : ""}`}>
                <Mountain className="mr-1.5 h-4 w-4" />
                Details
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
