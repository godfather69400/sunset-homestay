"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateRangePicker } from "@/components/booking/DateRangePicker";

type AvailabilityBarProps = { defaultCheckIn?: string; defaultCheckOut?: string; defaultGuests?: number; maxGuests: number };

export function AvailabilityBar({ defaultCheckIn, defaultCheckOut, defaultGuests = 2, maxGuests }: AvailabilityBarProps) {
  const router = useRouter();
  const [checkIn, setCheckIn] = useState(defaultCheckIn);
  const [checkOut, setCheckOut] = useState(defaultCheckOut);
  const [guests, setGuests] = useState(defaultGuests);
  const [calendar, setCalendar] = useState<Record<string, { rooms: number; capacity: number }>>();
  const [message, setMessage] = useState("");
  useEffect(() => { setCheckIn(defaultCheckIn); setCheckOut(defaultCheckOut); setGuests(defaultGuests); }, [defaultCheckIn, defaultCheckOut, defaultGuests]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/bookings/calendar", { signal: controller.signal })
      .then(async res => { if (res.ok) setCalendar((await res.json()).dates); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const insufficient = Object.entries(calendar ?? {}).filter(([, day]) => day.capacity < guests).map(([date]) => date);
  function onCheck() {
    if (!checkIn || !checkOut || checkOut <= checkIn) { setMessage("Choose check-in and check-out dates."); return; }
    if (!Number.isInteger(guests) || guests < 1 || guests > maxGuests) { setMessage(`Enter 1 to ${maxGuests} guests.`); return; }
    setMessage("");
    router.push(`/?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}#rooms`);
  }
  return (
    <section className="relative z-20 mx-auto -mt-10 w-[calc(100%-1.5rem)] max-w-5xl rounded-3xl border bg-card/95 p-4 shadow-soft backdrop-blur md:-mt-12 md:p-5">
      <form className="grid gap-3 md:grid-cols-4" onSubmit={event => { event.preventDefault(); onCheck(); }}>
        <div className="md:col-span-2">
          <Label className="mb-1.5 block text-xs uppercase tracking-wide text-muted-foreground">Check-in / Check-out</Label>
          <DateRangePicker checkIn={checkIn} checkOut={checkOut} bookedDates={insufficient} availabilityKnown={Boolean(calendar)} availabilityThrough={Object.keys(calendar ?? {}).sort().pop()} onChange={range => { setCheckIn(range.checkIn); setCheckOut(range.checkOut); setMessage(""); }} />
        </div>
        <div>
          <Label htmlFor="stay-guests" className="mb-1.5 block text-xs uppercase tracking-wide text-muted-foreground">Guests</Label>
          <Input id="stay-guests" type="number" min={1} max={maxGuests} required value={guests || ""} onChange={event => setGuests(Number(event.target.value))} className="h-12 rounded-2xl" />
        </div>
        <div className="flex items-end"><Button type="submit" disabled={maxGuests < 1} className="h-12 w-full">Check availability</Button></div>
      </form>
      {message && <p role="alert" className="mt-3 text-sm text-destructive">{message}</p>}
      <p className="mt-3 text-xs text-muted-foreground">Choose your dates and group size to see available rooms, complete stay prices and room combinations.</p>
    </section>
  );
}
