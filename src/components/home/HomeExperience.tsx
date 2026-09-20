"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { RoomCard } from "@/components/rooms/RoomCard";
import { BookingModal } from "@/components/booking/BookingModal";
import { usePhotoLightbox } from "@/components/rooms/PhotoGallery";
import { Wifi, Flame, Car, UtensilsCrossed, Laptop, Sunset } from "lucide-react";
import type { PublicRoom } from "@/lib/rooms";
import { PROPERTY } from "@/lib/constants";

const AMENITY_ICONS = [
  { icon: Wifi, label: "High-speed Wi-Fi" },
  { icon: Flame, label: "24-hr Hot Water / Geyser" },
  { icon: Sunset, label: "Mountain View Balcony" },
  { icon: UtensilsCrossed, label: "Homemade Himachali Food" },
  { icon: Car, label: "Free Parking" },
  { icon: Laptop, label: "Workstation" },
];

export function HomeExperience({
  rooms,
  checkIn,
  checkOut,
  guests,
}: {
  rooms: PublicRoom[];
  checkIn?: string;
  checkOut?: string;
  guests?: number;
}) {
  const [selected, setSelected] = useState<PublicRoom | null>(null);
  const [hoveredPhoto, setHoveredPhoto] = useState<number | null>(null);
  const sorted = useMemo(() => rooms, [rooms]);
  const propertyGallery = useMemo(() => [...PROPERTY.gallery], []);
  const { openAt: openPropertyPhoto, lightbox: propertyLightbox } = usePhotoLightbox(
    propertyGallery,
    "Sunset Point Homestay, Bir",
  );

  return (
    <>
      <section className="mx-auto mt-16 max-w-6xl px-4">
        <p className="text-sm uppercase tracking-[0.2em] text-primary">From the house in Vill Kotli</p>
        <h2 className="mt-2 font-serif text-3xl">The actual sunset, balcony and hillside</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          {propertyGallery.length} real photos of the house — tap any to see it full-screen.
        </p>
        <div className="-mx-4 mt-6 flex items-center overflow-x-auto px-8 pb-6 pt-2">
          {propertyGallery.map((src, index) => (
            <button
              type="button"
              key={src}
              onClick={() => openPropertyPhoto(index)}
              onMouseEnter={() => setHoveredPhoto(index)}
              onMouseLeave={() => setHoveredPhoto((current) => (current === index ? null : current))}
              onFocus={() => setHoveredPhoto(index)}
              onBlur={() => setHoveredPhoto((current) => (current === index ? null : current))}
              className={`group relative shrink-0 transition-transform duration-300 ease-out hover:-translate-y-3 hover:scale-105 focus-visible:-translate-y-3 focus-visible:scale-105 ${index > 0 ? "-ml-10 sm:-ml-14" : ""}`}
              style={{ zIndex: hoveredPhoto === index ? 50 : index }}
              aria-label={`View photo ${index + 1} of ${propertyGallery.length}`}
            >
              <span
                className="relative block h-44 w-32 overflow-hidden rounded-2xl border-4 border-background shadow-lg sm:h-60 sm:w-44"
                style={{ transform: `rotate(${((index % 2 === 0 ? -1 : 1) * (3 + (index % 3) * 2)).toFixed(0)}deg)` }}
              >
                <Image
                  src={src}
                  alt="Sunset Point Homestay, Bir"
                  fill
                  className="object-cover"
                  sizes="200px"
                />
              </span>
            </button>
          ))}
        </div>
        {propertyLightbox}
      </section>

      <section id="stay" className="mx-auto mt-16 max-w-6xl px-4">
        <div className="grid gap-6 md:grid-cols-3">
          {AMENITY_ICONS.map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
              <Icon className="h-5 w-5 text-primary" />
              <span className="text-sm">{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section id="rooms" className="mx-auto mt-16 max-w-6xl px-4">
        <div className="mb-8 max-w-2xl">
          <p className="text-sm uppercase tracking-[0.2em] text-primary">Four rooms</p>
          <h2 className="mt-2 font-serif text-4xl">Stay above Bir, looking at the Dhauladhar</h2>
          <p className="mt-3 text-muted-foreground">
            Photos are from this house — the sunset balcony, forest sit-outs and family terrace in Vill Kotli. Rates move for weekends and paragliding weeks.
          </p>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          {sorted.map((room) => (
            <RoomCard key={room.id} room={room} onBook={setSelected} />
          ))}
        </div>
      </section>

      <BookingModal
        room={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        initialCheckIn={checkIn}
        initialCheckOut={checkOut}
        initialGuests={guests}
      />
    </>
  );
}
