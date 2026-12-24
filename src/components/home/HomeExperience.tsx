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
import type { WebsiteOperatingMode } from "@/lib/operating-mode";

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
  websiteMode,
}: {
  rooms: PublicRoom[];
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  websiteMode: WebsiteOperatingMode | null;
}) {
  const [selected, setSelected] = useState<PublicRoom[]>([]);
  const [availability, setAvailability] = useState<{ results: RoomOption[]; combinations: { rooms: RoomAllocation[]; totalAmount: number; capacity: number }[]; availableCapacity: number } | null>(null);
  const [retry, setRetry] = useState(0);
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
  }, [checkIn, checkOut, guests, retry]);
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
          <h2 className="mt-2 font-serif text-4xl">A room with a slower rhythm</h2>
          <p className="mt-3 text-muted-foreground">
            Photos are from this house — the sunset balcony, forest sit-outs and family terrace in Vill Kotli. Rates move for weekends and paragliding weeks.
          </p>
          {websiteMode === "ENQUIRY_ONLY" && <p role="status" className="mt-3 text-sm text-primary">Online bookings are paused. Contact the owner to confirm dates.</p>}
          {websiteMode === "SHOWCASE" && <p role="status" className="mt-3 text-sm text-primary">Online bookings and calendar synchronization are paused. Contact the owner.</p>}
          {!websiteMode && <p role="alert" className="mt-3 text-sm text-destructive">Booking status is unavailable. Contact the owner before making plans.</p>}
        </div>
        {checkIn && checkOut && <div className="mb-6 rounded-2xl border bg-card p-5" aria-live="polite">
          <h3 className="font-serif text-2xl">Availability for {guests} guests</h3>
          <p className="mt-1 text-sm text-muted-foreground">{checkIn} to {checkOut}</p>
          {checking && <p className="mt-3 text-sm">Checking live room availability...</p>}
          {error && <div className="mt-3 space-y-2" role="alert"><p className="text-sm text-destructive">{error}</p><a className="inline-flex rounded-full border px-4 py-2 text-sm" href={`https://wa.me/${PROPERTY.phoneDigits}`}>Ask the owner about these dates</a><Button variant="outline" className="ml-2" onClick={() => setRetry(value => value + 1)}>Try again</Button></div>}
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
                    {websiteMode === "LIVE" ? (
                      <Button className="w-full" disabled={selectedRooms.length !== option.rooms.length} onClick={() => setSelected(selectedRooms)}>Book {option.rooms.length === 1 ? "this room" : "these rooms"}</Button>
                    ) : websiteMode ? (
                      <Button className="w-full" asChild><a href={`https://wa.me/${PROPERTY.phoneDigits}`}>Ask owner to book</a></Button>
                    ) : (
                      <Button className="w-full" disabled>Booking status unavailable</Button>
                    )}
                  </div>;
                })}
              </div>
            )}
          </>}
        </div>}
        {rooms.length === 0 && <p className="rounded-xl border p-4">No rooms are currently available to book online. Please contact the homestay.</p>}
        <div className="grid gap-6 md:grid-cols-2">
          {sorted.map((room) => (
            <RoomCard key={room.id} room={room} availability={availability?.results.find(result => result.roomId === room.id)} requestedGuests={guests} checkIn={checkIn} checkOut={checkOut} checking={checking || Boolean(error)} onBook={room => setSelected([room])} websiteMode={websiteMode} />
          ))}
        </div>
      </section>


      <section id="gallery" className="mx-auto mt-20 max-w-6xl scroll-mt-24 px-4">
        <p className="text-sm uppercase tracking-[0.2em] text-primary">Life at Sunset Point</p>
        <h2 className="mt-2 font-serif text-3xl">Stay for the view. Remember the moments.</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          {propertyGallery.length} real photos of the house — tap any to see it full-screen.
        </p>
        <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {propertyGallery.slice(0, 5).map((src, index) => (
            <button type="button" key={src} onClick={() => openPropertyPhoto(index)}
              className={`group relative overflow-hidden rounded-2xl bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${index === 0 ? "col-span-2 aspect-[4/3] md:row-span-2 md:aspect-auto" : "aspect-[4/3]"}`}
              aria-label={`Open photo: ${["clouds over the Bir valley", "sunset from the balcony", "an evening on the balcony", "the shared terrace", "a sunlit room"][index]}`}>
              <Image src={src} alt={["Clouds over the Bir valley", "Golden sunset from the balcony", "An evening on the homestay balcony", "Guests on the shared terrace", "Sunlight through corner windows in a room"][index]} fill className="object-cover transition-transform duration-500 group-hover:scale-105" sizes="(max-width: 768px) 50vw, 560px" />
            </button>
          ))}
        </div>
        <Button variant="outline" className="mt-5 rounded-full" onClick={() => openPropertyPhoto(0)}>Explore all {propertyGallery.length} photographs</Button>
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
