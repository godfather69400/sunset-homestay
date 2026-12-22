"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { RoomCard } from "@/components/rooms/RoomCard";
import { BookingModal } from "@/components/booking/BookingModal";
import { usePhotoLightbox } from "@/components/rooms/PhotoGallery";
import { Wifi, Flame, Car, UtensilsCrossed, Laptop, Sunset } from "lucide-react";
import type { PublicRoom } from "@/lib/rooms";
import { Button } from "@/components/ui/button";
import { formatInr } from "@/lib/utils";
import type { RoomOption, RoomAllocation } from "@/lib/room-allocation";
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
  const [selected, setSelected] = useState<PublicRoom[]>([]);
  const [availability, setAvailability] = useState<{ results: RoomOption[]; combinations: { rooms: RoomAllocation[]; totalAmount: number; capacity: number }[]; availableCapacity: number } | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setAvailability(null);
    setError("");
    if (!checkIn || !checkOut || !guests) { setChecking(false); return; }
    const controller = new AbortController();
    setChecking(true);
    fetch(`/api/bookings/availability?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}&guests=${guests}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Availability could not be checked.");
        setAvailability(data);
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [checkIn, checkOut, guests]);
  const [hoveredPhoto, setHoveredPhoto] = useState<number | null>(null);
  const sorted = useMemo(() => [...rooms].sort((a, b) => Number(Boolean(availability?.results.find(row => row.roomId === b.id)?.available)) - Number(Boolean(availability?.results.find(row => row.roomId === a.id)?.available))), [rooms, availability]);
  const propertyGallery = useMemo(() => [...PROPERTY.gallery], []);
  const { openAt: openPropertyPhoto, lightbox: propertyLightbox } = usePhotoLightbox(
    propertyGallery,
    "Sunset Point Homestay, Bir",
  );

  return (
    <>
      <section id="rooms" className="mx-auto mt-16 max-w-6xl px-4">
        <div className="mb-8 max-w-2xl">
          <p className="text-sm uppercase tracking-[0.2em] text-primary">{rooms.length} rooms</p>
          <h2 className="mt-2 font-serif text-4xl">Stay above Bir, looking at the Dhauladhar</h2>
          <p className="mt-3 text-muted-foreground">
            Photos are from this house — the sunset balcony, forest sit-outs and family terrace in Vill Kotli. Rates move for weekends and paragliding weeks.
          </p>
        </div>
        {checkIn && checkOut && <div className="mb-6 rounded-2xl border bg-card p-5" aria-live="polite">
          <h3 className="font-serif text-2xl">Availability for {guests} guests</h3>
          <p className="mt-1 text-sm text-muted-foreground">{checkIn} to {checkOut}</p>
          {checking && <p className="mt-3 text-sm">Checking live room availability...</p>}
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
          {availability && <>
            <p className="mt-3 font-medium">{availability.results.filter(room => room.available).length} rooms free &middot; capacity for {availability.availableCapacity} guests for the full stay.</p>
            {!availability.combinations.length ? <p className="mt-2 text-sm text-destructive">There is insufficient space for your group on these dates. Try different dates or fewer guests.</p> : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {availability.combinations.map((option, index) => {
                  const selectedRooms = option.rooms.map(item => rooms.find(room => room.id === item.roomId)).filter((room): room is PublicRoom => Boolean(room));
                  return <div key={option.rooms.map(item => item.roomId).join(",")} className="rounded-xl border p-4">
                    {index === 0 && <p className="text-xs font-semibold text-primary">Recommended</p>}
                    <p className="font-medium">{option.rooms.length} room{option.rooms.length > 1 ? "s" : ""} &middot; {formatInr(option.totalAmount)} total</p>
                    <ul className="my-2 text-sm text-muted-foreground">{option.rooms.map(item => <li key={item.roomId}>{rooms.find(room => room.id === item.roomId)?.name ?? item.roomId} &middot; {item.guests} guest{item.guests > 1 ? "s" : ""}</li>)}</ul>
                    <Button className="w-full" disabled={selectedRooms.length !== option.rooms.length} onClick={() => setSelected(selectedRooms)}>Book {option.rooms.length === 1 ? "this room" : "these rooms"}</Button>
                  </div>;
                })}
              </div>
            )}
          </>}
        </div>}
        {rooms.length === 0 && <p className="rounded-xl border p-4">No rooms are currently available to book online. Please contact the homestay.</p>}
        <div className="grid gap-6 md:grid-cols-2">
          {sorted.map((room) => (
            <RoomCard key={room.id} room={room} availability={availability?.results.find(result => result.roomId === room.id)} requestedGuests={guests} checking={checking} onBook={room => setSelected([room])} />
          ))}
        </div>
      </section>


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
        <h2 className="mb-4 font-serif text-3xl">Amenities &amp; services</h2>
        <div className="grid gap-6 md:grid-cols-3">
          {AMENITY_ICONS.map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
              <Icon className="h-5 w-5 text-primary" />
              <span className="text-sm">{label}</span>
            </div>
          ))}
        </div>
        <a className="mt-4 inline-flex rounded-full border px-4 py-2 text-sm font-medium" href={`https://wa.me/${PROPERTY.phoneDigits}?text=${encodeURIComponent("Namaste, I would like to know about food, taxi and activities during my stay.")}`} target="_blank" rel="noreferrer">Ask about meals, taxis and activities</a>
      </section>


      <BookingModal
        room={selected[0] ?? null}
        additionalRooms={selected.slice(1)}
        open={selected.length > 0}
        onOpenChange={(open) => {
          if (!open) setSelected([]);
        }}
        initialCheckIn={checkIn}
        initialCheckOut={checkOut}
        initialGuests={guests}
      />
    </>
  );
}
