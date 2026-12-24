"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateRangePicker } from "@/components/booking/DateRangePicker";
import { PROPERTY } from "@/lib/constants";
import type { WebsiteOperatingMode } from "@/lib/operating-mode";

type AvailabilityBarProps = { defaultCheckIn?: string; defaultCheckOut?: string; defaultGuests?: number; maxGuests: number };

export function AvailabilityBar({ defaultCheckIn, defaultCheckOut, defaultGuests = 2, maxGuests }: AvailabilityBarProps) {
  const router = useRouter();
  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [guests, setGuests] = useState(defaultGuests);
  const [calendar, setCalendar] = useState<Record<string, { rooms: number; capacity: number }>>();
  const [message, setMessage] = useState("");
  const [websiteMode, setWebsiteMode] = useState<WebsiteOperatingMode | null>(null);
  const [availabilityReady, setAvailabilityReady] = useState(false);
  useEffect(() => { setCheckIn(defaultCheckIn); setCheckOut(defaultCheckOut); setGuests(defaultGuests); }, [defaultCheckIn, defaultCheckOut, defaultGuests]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bookings/calendar", { signal: controller.signal })
      .then(async res => {
        const data = await res.json();
        if (data.mode) setWebsiteMode(data.mode);
        if (data.mode === "SHOWCASE") {
          setMessage(data.message || "Online bookings and calendar synchronization are paused. Contact the owner.");
        } else if (res.ok) {
          setCalendar(data.dates);
          setAvailabilityReady(true);
        } else {
          setMessage(data.error || "Online availability is being verified. Contact the owner to confirm your stay.");
        }
      })
      .catch(() => { if (!controller.signal.aborted) setMessage("Availability could not be loaded. Contact the owner or try again."); });
    return () => controller.abort();
  }, []);
  const insufficient = Object.entries(calendar ?? {}).filter(([, day]) => day.capacity < guests).map(([date]) => date);
  function onCheck() {
    if (!availabilityReady || websiteMode === "SHOWCASE") {
      setMessage("Online availability cannot be confirmed right now. Please contact the owner.");
      return;
    }
    if (!checkIn || !checkOut || checkOut <= checkIn) { setMessage("Choose check-in and check-out dates."); return; }
    if (!Number.isInteger(guests) || guests < 1 || guests > maxGuests) { setMessage(`Enter 1 to ${maxGuests} guests.`); return; }
    setMessage("");
    router.push(`/?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}#rooms`);
  }
  return (
    <section id="find-stay" className="relative z-20 mx-auto -mt-10 w-[calc(100%-1.5rem)] max-w-5xl scroll-mt-8 rounded-3xl border bg-card/95 p-4 shadow-soft backdrop-blur md:-mt-12 md:p-6">
      <p className="mb-4 font-serif text-2xl">A few days in the mountains?</p>
      <form className="grid gap-3 md:grid-cols-4" onSubmit={event => { event.preventDefault(); onCheck(); }}>
        <div className="md:col-span-2">
          <Label className="mb-1.5 block text-xs uppercase tracking-wide text-muted-foreground">Check-in / Check-out</Label>
          <DateRangePicker checkIn={checkIn} checkOut={checkOut} bookedDates={insufficient} availabilityKnown={Boolean(calendar)} availabilityThrough={Object.keys(calendar ?? {}).sort().pop()} onChange={range => { setCheckIn(range.checkIn); setCheckOut(range.checkOut); setMessage(""); }} />
        </div>
        <div>
          <Label htmlFor="stay-guests" className="mb-1.5 block text-xs uppercase tracking-wide text-muted-foreground">Guests</Label>
          <Input id="stay-guests" type="number" min={1} max={maxGuests} required value={guests || ""} onChange={event => setGuests(Number(event.target.value))} className="h-12 rounded-2xl" />
        </div>
        <div className="flex items-end"><Button type="submit" disabled={maxGuests < 1 || !availabilityReady || websiteMode === "SHOWCASE"} className="h-12 w-full">{websiteMode === "ENQUIRY_ONLY" ? "Check dates" : "Check availability"}</Button></div>
      </form>
      {message && <p role="alert" className={`mt-3 text-sm ${websiteMode === "ENQUIRY_ONLY" || websiteMode === "SHOWCASE" ? "text-primary" : "text-destructive"}`}>{message}</p>}
      {websiteMode === "ENQUIRY_ONLY" && <p className="mt-2 text-sm text-primary">Enquiry only: contact the owner to confirm a reservation.</p>}
      <p className="mt-3 text-xs text-muted-foreground">Choose dates and guests for complete stay prices. Daily calendar capacity can differ from rooms available throughout your stay.</p>
      <a className="mt-2 inline-block text-sm text-primary underline underline-offset-4" href={`https://wa.me/${PROPERTY.phoneDigits}`}>Prefer to talk? Enquire on WhatsApp</a>
    </section>
  );
}
