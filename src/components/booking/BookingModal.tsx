"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateRangePicker } from "@/components/booking/DateRangePicker";
import { addDays, formatInr, parseDateKey, todayKeyIst, toDateKey } from "@/lib/utils";
import { allocateGuests } from "@/lib/room-allocation";
import { splitDeposit } from "@/lib/pricing";
import { PROPERTY } from "@/lib/constants";
import type { PublicRoom } from "@/lib/rooms";
import type { WebsiteOperatingMode } from "@/lib/operating-mode";

const guestSchema = z.object({
  guestName: z.string().min(2, "Please enter your name"),
  guestPhone: z.string().min(10, "Enter a valid phone"),
  guestEmail: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((value) => !value || z.string().email().safeParse(value).success, {
      message: "Enter a valid email",
    }),
  guests: z.coerce.number().int().min(1).max(32),
});

type GuestForm = z.infer<typeof guestSchema>;

type QuoteNight = { date: string; amount: number; weekend: boolean; overridden: boolean };

type BookingModalProps = {
  room: PublicRoom | null;
  additionalRooms?: PublicRoom[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialCheckIn?: string;
  initialCheckOut?: string;
  initialGuests?: number;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) {
      resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Razorpay"));
    document.body.appendChild(script);
  });
}

export function BookingModal({
  room,
  additionalRooms = [],
  open,
  onOpenChange,
  initialCheckIn,
  initialCheckOut,
  initialGuests = 2,
}: BookingModalProps) {
  const selectedRooms = room ? [room, ...additionalRooms] : [];
  const roomIds = selectedRooms.map(item => item.id).join(",");
  const capacity = selectedRooms.reduce((sum, item) => sum + item.maxGuests, 0);
  const [checkIn, setCheckIn] = useState(initialCheckIn);
  const [checkOut, setCheckOut] = useState(initialCheckOut);
  const [bookedDates, setBookedDates] = useState<string[]>([]);
  const [calendarLoaded, setCalendarLoaded] = useState(false);
  const [quote, setQuote] = useState<{ totalAmount: number; nights: number; breakdown: QuoteNight[]; roomTotals: number[] } | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [availabilityError, setAvailabilityError] = useState("");
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [depositPercent, setDepositPercent] = useState(100);
  const [websiteMode, setWebsiteMode] = useState<WebsiteOperatingMode | null>(null);
  const [cancellationPolicy, setCancellationPolicy] = useState<{
    freeCancellationDays: number;
    cancellationFeePercent: number;
  } | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then(async (res) => {
        if (!res.ok) throw new Error("Booking status unavailable");
        return res.json();
      })
      .then((data) => {
        if (data.websiteMode === "LIVE" || data.websiteMode === "ENQUIRY_ONLY" || data.websiteMode === "SHOWCASE") {
          setWebsiteMode(data.websiteMode);
        }
        if (typeof data.depositPercent === "number") setDepositPercent(data.depositPercent);
        if (typeof data.freeCancellationDays === "number" && typeof data.cancellationFeePercent === "number") {
          setCancellationPolicy({
            freeCancellationDays: data.freeCancellationDays,
            cancellationFeePercent: data.cancellationFeePercent,
          });
        }
      })
      .catch(() => {});
  }, []);

  const form = useForm<GuestForm>({
    resolver: zodResolver(guestSchema),
    defaultValues: {
      guestName: "",
      guestPhone: "",
      guestEmail: "",
      guests: initialGuests,
    },
  });
  const guests = form.watch("guests");
  const resetGuestCount = form.setValue;

  useEffect(() => {
    setCheckIn(initialCheckIn);
    setCheckOut(initialCheckOut);
    resetGuestCount("guests", Math.max(1, Math.min(initialGuests, capacity || initialGuests)));
  }, [initialCheckIn, initialCheckOut, initialGuests, roomIds, capacity, resetGuestCount]);

  useEffect(() => {
    if (!open || !roomIds || roomIds.includes("fallback-")) return;
    const controller = new AbortController();
    setBookedDates([]);
    setCalendarLoaded(false);
    const ids = roomIds.split(",");
    Promise.all(ids.map(id => fetch(`/api/rooms/${id}/occupied`, { signal: controller.signal }).then(async res => {
      if (!res.ok) throw new Error("Calendar unavailable");
      return (await res.json()).dates as string[];
    }))).then(dates => { setBookedDates(Array.from(new Set(dates.flat()))); setCalendarLoaded(true); }).catch(() => {});
    return () => controller.abort();
  }, [roomIds, open]);

  useEffect(() => {
    setQuote(null);
    setAvailable(null);
    setAvailabilityError("");
    if (!open || !roomIds || !checkIn || !checkOut || checkOut <= checkIn || roomIds.includes("fallback-")) { setChecking(false); return; }
    if (!Number.isInteger(Number(guests)) || Number(guests) < roomIds.split(",").length || Number(guests) > capacity) {
      setAvailable(false);
      setAvailabilityError(`These rooms accommodate up to ${capacity} guests. Select suitable rooms and guest count.`);
      setChecking(false);
      return;
    }
    const controller = new AbortController();
    setChecking(true);
    const params = new URLSearchParams({ checkIn, checkOut, guests: String(guests) });
    if (!roomIds.includes(",")) params.set("roomId", roomIds);
    fetch(`/api/bookings/availability?${params}`, { signal: controller.signal })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Availability check failed");
        const ids = roomIds.split(",");
        const results = (data.results ?? []).filter((item: { roomId: string }) => ids.includes(item.roomId));
        const free = results.length === ids.length && results.every((item: { available: boolean }) => item.available) && Boolean(allocateGuests(results, Number(guests)));
        setAvailable(free);
        if (!free) { setAvailabilityError("One or more selected rooms are unavailable for this stay. Try another date or room combination."); return; }
        const breakdown = results[0].breakdown.map((night: QuoteNight, index: number) => ({
          ...night, amount: results.reduce((sum: number, item: { breakdown: QuoteNight[] }) => sum + item.breakdown[index].amount, 0),
        }));
        const roomTotals = results.map((item: { totalAmount: number }) => item.totalAmount);
        setQuote({ nights: results[0].nights, totalAmount: roomTotals.reduce((sum: number, total: number) => sum + total, 0), breakdown, roomTotals });
      })
      .catch(error => { if (!controller.signal.aborted) { setAvailable(false); setAvailabilityError(error.message); } })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [roomIds, checkIn, checkOut, guests, capacity, open]);

  const deposit = quote ? quote.roomTotals.reduce((sum, total) => sum + splitDeposit(total, depositPercent).depositAmount, 0) : 0;
  const canPay = useMemo(
    () => Boolean(websiteMode === "LIVE" && room && checkIn && checkOut && available && quote && quote.nights > 0),
    [websiteMode, room, checkIn, checkOut, available, quote],
  );

  async function onSubmit(values: GuestForm) {
    if (websiteMode !== "LIVE") {
      toast.error(websiteMode
        ? "Online booking is paused. Please contact the owner."
        : "Booking status is unavailable. Please contact the owner.");
      return;
    }
    if (!room || !checkIn || !checkOut || !canPay || checking || submitting) return;
    if (room.id.startsWith("fallback-")) {
      toast.error("Live booking is temporarily unavailable. Please contact the homestay.");
      return;
    }

    setSubmitting(true);
    try {
      await loadRazorpay();
      const response = await fetch("/api/bookings/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomIds: roomIds.split(","),
          checkIn,
          checkOut,
          ...values,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Could not start checkout");
      }

      let verifying = false;
      const razorpay = new window.Razorpay!({
        key: data.razorpayKeyId,
        amount: data.amount * 100,
        currency: "INR",
        name: PROPERTY.name,
        modal: { ondismiss: async () => {
          if (verifying) return;
          try {
            const response = await fetch("/api/bookings/cancel", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ bookingNumber: data.bookingNumber, guestPhone: values.guestPhone, releaseOnly: true }),
            });
            if (!response.ok) toast.error(`Check reservation ${data.bookingNumber} under Manage booking before retrying.`);
          } catch {
            toast.error(`Check reservation ${data.bookingNumber} under Manage booking before retrying.`);
          } finally { setSubmitting(false); }
        } },
        description:
          data.balanceDue > 0
            ? `${selectedRooms.map(item => item.name).join(" + ")} · ${data.nights} night(s) · advance payment`
            : `${selectedRooms.map(item => item.name).join(" + ")} · ${data.nights} night(s)`,
        order_id: data.razorpayOrderId,
        prefill: {
          name: values.guestName,
          email: values.guestEmail || undefined,
          contact: values.guestPhone,
        },
        theme: { color: "#C45C26" },
        handler: async (payment: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          verifying = true;
          try {
            const verify = await fetch("/api/bookings/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payment),
            });
            const verified = await verify.json();
            if (!verify.ok) throw new Error(verified.error || "Payment confirmation is pending.");
            window.location.href = `/booking/success?ref=${verified.bookingNumber}`;
          } catch {
            toast.error("Payment confirmation is pending. Check your reservation before paying again.");
            window.location.href = `/manage-booking?ref=${data.bookingNumber}`;
          }
        },
      });
      razorpay.open();
      return;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Booking failed");
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Book {selectedRooms.length > 1 ? `${selectedRooms.length} rooms` : room?.name ?? "your stay"}</DialogTitle>
          <DialogDescription>
            {websiteMode === "ENQUIRY_ONLY" || websiteMode === "SHOWCASE"
              ? "Online booking is paused. Please contact the owner to confirm your stay."
              : "Review available rooms, stay dates and the total before paying securely with UPI or card."}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
          {selectedRooms.length > 1 && <div className="rounded-xl bg-muted p-3 text-sm">{selectedRooms.map(item => <p key={item.id}>{item.name} &middot; up to {item.maxGuests} guests</p>)}</div>}
          <div>
            <Label>Stay dates</Label>
            <div className="mt-2">
              <DateRangePicker
                checkIn={checkIn}
                checkOut={checkOut}
                bookedDates={bookedDates}
                availabilityKnown={calendarLoaded}
                availabilityThrough={toDateKey(addDays(parseDateKey(todayKeyIst())!, 365))}
                numberOfMonths={1}
                onChange={(range) => {
                  setCheckIn(range.checkIn);
                  setCheckOut(range.checkOut);
                }}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="guestName">Full name</Label>
              <Input id="guestName" className="mt-1" {...form.register("guestName")} />
            </div>
            <div>
              <Label htmlFor="guests">Guests</Label>
              <Input id="guests" type="number" min={1} max={capacity || 4} className="mt-1" {...form.register("guests")} />
            </div>
            <div>
              <Label htmlFor="guestPhone">WhatsApp number</Label>
              <Input id="guestPhone" className="mt-1" placeholder="98xxxxxxxx" required {...form.register("guestPhone")} />
              <p className="mt-1 text-xs text-muted-foreground">Required. Confirmation is sent here.</p>
            </div>
            <div>
              <Label htmlFor="guestEmail">Email (optional)</Label>
              <Input id="guestEmail" type="email" className="mt-1" placeholder="If you want a copy by mail" {...form.register("guestEmail")} />
            </div>
          </div>

          {Object.values(form.formState.errors).map((error, index) => <p key={index} className="text-sm text-destructive">{error.message}</p>)}
          {checking && <p className="text-sm text-muted-foreground">Checking availability...</p>}
          {available === false && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {availabilityError || "Rooms unavailable. Try other dates."}
            </p>
          )}

          {quote && available && !checking && (
            <div className="rounded-2xl bg-muted p-4 text-sm">
              <div className="flex items-center justify-between">
                <span>
                  {quote.nights} night{quote.nights > 1 ? "s" : ""}
                </span>
                <strong>{formatInr(quote.totalAmount)}</strong>
              </div>
              <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto text-muted-foreground">
                {quote.breakdown.map((night) => (
                  <li key={night.date} className="flex justify-between">
                    <span>
                      {night.date}
                      {night.overridden ? " · seasonal" : ""}
                    </span>
                    <span>{formatInr(night.amount)}</span>
                  </li>
                ))}
              </ul>
              {depositPercent < 100 ? (
                (() => {
                  const depositAmount = deposit;
                  const balanceDue = quote.totalAmount - deposit;
                  return (
                    <div className="mt-3 space-y-1 border-t pt-2">
                      <div className="flex justify-between font-medium text-foreground">
                        <span>Pay now ({depositPercent}% advance)</span>
                        <span>{formatInr(depositAmount)}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span>Balance at check-in</span>
                        <span>{formatInr(balanceDue)}</span>
                      </div>
                    </div>
                  );
                })()
              ) : null}
              <p className="mt-2 text-xs">
                Check-in {PROPERTY.checkIn} · Check-out {PROPERTY.checkOut}
              </p>
            </div>
          )}

          {cancellationPolicy && (
            <p className="text-center text-xs text-muted-foreground">
              Free cancellation up to {cancellationPolicy.freeCancellationDays} day(s) before check-in. After that a{" "}
              {cancellationPolicy.cancellationFeePercent}% fee applies.{" "}
              <a href="/manage-booking" className="underline underline-offset-4">
                Manage or cancel a booking
              </a>
            </p>
          )}

          <Button type="submit" className="w-full" disabled={!canPay || checking || submitting}>
            {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {websiteMode !== "LIVE"
              ? "Online booking paused"
              : depositPercent < 100 && quote
              ? `Pay ${formatInr(deposit)} now`
              : "Pay with UPI / Cards"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
