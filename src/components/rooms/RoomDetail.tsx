"use client";

import { useEffect, useState } from "react";
import { BookingModal } from "@/components/booking/BookingModal";
import { PhotoGallery } from "@/components/rooms/PhotoGallery";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/booking/DateRangePicker";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { addDays, formatInr, parseDateKey, todayKeyIst, toDateKey } from "@/lib/utils";
import type { PublicRoom } from "@/lib/rooms";
import { PROPERTY } from "@/lib/constants";
import type { WebsiteOperatingMode } from "@/lib/operating-mode";

export function RoomDetail({ room, initialDates = {}, initialGuests }: { room: PublicRoom; initialDates?: { checkIn?: string; checkOut?: string }; initialGuests?: number }) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState<{ checkIn?: string; checkOut?: string }>(initialDates);
  const [guests, setGuests] = useState(initialGuests ?? Math.min(2, room.maxGuests));
  const [occupied, setOccupied] = useState<string[]>([]);
  const [calendarLoaded, setCalendarLoaded] = useState(false);
  const [checking, setChecking] = useState(false);
  const [quote, setQuote] = useState<{ available: boolean; totalAmount: number; nights: number } | null>(null);
  const [error, setError] = useState("");
  const [websiteMode, setWebsiteMode] = useState<WebsiteOperatingMode | null>(null);
  const [modeLoaded, setModeLoaded] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/settings", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Booking status unavailable");
        const data = await response.json();
        if (data.websiteMode === "LIVE" || data.websiteMode === "ENQUIRY_ONLY" || data.websiteMode === "SHOWCASE") setWebsiteMode(data.websiteMode);
      })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setModeLoaded(true); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/rooms/${room.slug}/occupied`, { signal: controller.signal }).then(async response => {
      if (!response.ok) return;
      setOccupied((await response.json()).dates);
      setCalendarLoaded(true);
    }).catch(() => {});
    return () => controller.abort();
  }, [room.slug]);
  useEffect(() => {
    setQuote(null);
    setError("");
    if (!dates.checkIn || !dates.checkOut || guests < 1 || guests > room.maxGuests) { setChecking(false); return; }
    const controller = new AbortController();
    setChecking(true);
    fetch(`/api/bookings/availability?roomId=${room.id}&checkIn=${dates.checkIn}&checkOut=${dates.checkOut}&guests=${guests}`, { signal: controller.signal })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.results?.[0]) throw new Error(data.error || "Live availability is temporarily unavailable.");
        setQuote(data.results[0]);
      }).catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [dates.checkIn, dates.checkOut, guests, room.id, room.maxGuests]);

  return (
    <main className="pt-24">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-20 lg:grid-cols-[1.2fr_0.8fr]">
        <PhotoGallery images={room.images} alt={room.name} />
        <div className="rounded-3xl border bg-card p-6 shadow-soft">
          <p className="text-sm uppercase tracking-[0.2em] text-primary">{room.viewType}</p>
          <h1 className="mt-2 font-serif text-4xl">{room.name}</h1>
          <p className="mt-3 text-muted-foreground">{room.description}</p>
          <p className="mt-4 font-serif text-3xl">
            {formatInr(room.basePrice)} <span className="text-base font-sans text-muted-foreground">/ night</span>
          </p>
          <p className="text-sm text-muted-foreground">
            {room.bedType} · up to {room.maxGuests} guests
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {room.amenities.map((amenity) => (
              <Badge key={amenity}>{amenity}</Badge>
            ))}
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Check-in {PROPERTY.checkIn} · Check-out {PROPERTY.checkOut}
          </p>
          <div className="mt-6 space-y-3 rounded-2xl border p-4">
            <h2 className="font-serif text-xl">Check availability</h2>
            <DateRangePicker {...dates} bookedDates={occupied} availabilityKnown={calendarLoaded} availabilityThrough={toDateKey(addDays(parseDateKey(todayKeyIst())!, 365))} onChange={setDates} />
            <label className="block text-sm">Guests<Input type="number" min={1} max={room.maxGuests} value={guests || ""} onChange={event => setGuests(Number(event.target.value))} /></label>
            <div aria-live="polite" className="text-sm">
              {checking && "Checking live dates..."}
              {error && <p className="text-destructive">{error}</p>}
              {guests > room.maxGuests && <p>Your group needs more space. Check other rooms to choose a combination.</p>}
              {quote && <p className={quote.available ? "text-emerald-700" : "text-destructive"}>{quote.available ? `Available - ${formatInr(quote.totalAmount)} for ${quote.nights} night(s)` : "This room is unavailable for these dates."}</p>}
            </div>
            {modeLoaded && websiteMode === "ENQUIRY_ONLY" && <p role="status" className="text-primary">Online bookings are paused. Contact the owner to confirm your stay.</p>}
            {modeLoaded && websiteMode === "SHOWCASE" && <p role="status" className="text-primary">Online bookings and calendar synchronization are paused. Contact the owner.</p>}
            {modeLoaded && !websiteMode && <p role="alert" className="text-destructive">Booking status is unavailable. Contact the owner before making plans.</p>}
            <Button className="w-full" size="lg" disabled={!room.isActive || !modeLoaded || checking || !quote?.available || websiteMode !== "LIVE"} onClick={() => setOpen(true)}>
              {websiteMode === "LIVE" ? "Book this room" : "Online booking paused"}
            </Button>
            <Button className="w-full" variant="outline" asChild><Link href={dates.checkIn && dates.checkOut ? `/?checkIn=${dates.checkIn}&checkOut=${dates.checkOut}&guests=${guests}#rooms` : "/#rooms"}>Check other rooms or book for a larger group</Link></Button>
            <a className="block text-center text-sm text-primary underline underline-offset-4" href={`https://wa.me/${PROPERTY.phoneDigits}`}>Ask the owner about your stay</a>
          </div>
        </div>
      </div>
      <BookingModal room={room} open={open} onOpenChange={setOpen} initialCheckIn={dates.checkIn} initialCheckOut={dates.checkOut} initialGuests={guests} />
    </main>
  );
}
