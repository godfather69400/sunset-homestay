"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDisplayDate, formatInr } from "@/lib/utils";

type BookingDetails = {
  bookingNumber: string;
  guestPhone: string;
  roomName: string;
  rooms?: { name: string; guests: number }[];
  refundStatus?: string | null;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  totalAmount: number;
  depositAmount: number;
  balanceDue: number;
  paymentStatus: "PENDING" | "PAID" | "FAILED" | "CANCELLED";
  cancelledAt: string | null;
  refundAmount: number | null;
};

type RefundPreview = {
  daysUntilCheckIn: number;
  isFree: boolean;
  feeAmount: number;
  refundAmount: number;
};

type Policy = { freeCancellationDays: number; cancellationFeePercent: number };

export default function ManageBookingPage() {
  const [bookingNumber, setBookingNumber] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [refundPreview, setRefundPreview] = useState<RefundPreview | null>(null);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [canCancel, setCanCancel] = useState(false);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [existingReview, setExistingReview] = useState<{ rating: number; comment: string } | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [result, setResult] = useState<{ refundAmount: number; refundedAutomatically: boolean; refundStatus?: string } | null>(null);

  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref) setBookingNumber(ref);
  }, []);

  async function lookup(event: FormEvent) {
    event.preventDefault();
    if (!bookingNumber.trim() && !guestPhone.trim()) {
      toast.error("Enter your booking ID or the phone number you booked with.");
      return;
    }
    setLoading(true);
    setBooking(null);
    setCanCancel(false);
    setCanReview(false);
    setResult(null);
    try {
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingNumber, guestPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Booking not found");
        setBooking(null);
        setCanReview(false);
        setExistingReview(null);
        return;
      }
      setIdentityConfirmed(Boolean(data.identityConfirmed));
      // Lock in the exact ID + phone the server matched — cancelling/reviewing
      // always uses these, even if the guest only typed one of the two above.
      if (data.booking.bookingNumber) setBookingNumber(data.booking.bookingNumber);
      if (data.booking.guestPhone) setGuestPhone(data.booking.guestPhone);
      setBooking(data.booking);
      setRefundPreview(data.refundPreview);
      setPolicy(data.policy);
      setCanCancel(data.canCancel);
      setCanReview(Boolean(data.canReview));
      setExistingReview(data.existingReview ?? null);
    } catch {
      toast.error("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function cancelBooking() {
    if (!booking) return;
    const confirmText =
      refundPreview && refundPreview.refundAmount > 0
        ? `Cancel the entire reservation? ₹${refundPreview.refundAmount} will be refunded.`
        : "Cancel the entire reservation? No refund is due as per the policy for these dates.";
    if (!window.confirm(confirmText)) return;

    setCancelling(true);
    try {
      const res = await fetch("/api/bookings/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingNumber: booking.bookingNumber, guestPhone: booking.guestPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not cancel booking");
        return;
      }
      setResult({ refundAmount: data.refundAmount, refundedAutomatically: data.refundedAutomatically, refundStatus: data.refundStatus });
      setBooking({ ...booking, paymentStatus: "CANCELLED", refundAmount: data.refundAmount, refundStatus: data.refundStatus });
      setCanCancel(false);
      toast.success("Booking cancelled");
    } catch {
      toast.error("Could not confirm cancellation. Find your booking again to check its status.");
    } finally {
      setCancelling(false);
    }
  }

  async function submitReview() {
    if (!booking) return;
    setReviewing(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingNumber, guestPhone, rating, comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Could not save review");
        return;
      }
      setExistingReview({ rating, comment });
      setCanReview(false);
      toast.success("Thank you — your review is on the website");
    } finally {
      setReviewing(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg px-4 pb-20 pt-28">
      <h1 className="font-serif text-3xl">Manage your booking</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Find your reservation using the booking ID from your confirmation or your phone number. Enter both to cancel or leave a review.
      </p>

      <form className="mt-6 space-y-4 rounded-2xl border bg-card p-5" onSubmit={lookup}>
        <div>
          <Label htmlFor="bookingNumber">Booking ID</Label>
          <Input
            id="bookingNumber"
            className="mt-1"
            placeholder="SPH-20260919-AB12"
            value={bookingNumber}
            onChange={(event) => { setBookingNumber(event.target.value); setIdentityConfirmed(false); setCanCancel(false); setCanReview(false); }}
          />
        </div>
        <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
        </div>
        <div>
          <Label htmlFor="guestPhone">Phone number used to book</Label>
          <Input
            id="guestPhone"
            className="mt-1"
            placeholder="98xxxxxxxx"
            value={guestPhone}
            onChange={(event) => { setGuestPhone(event.target.value); setIdentityConfirmed(false); setCanCancel(false); setCanReview(false); }}
          />
        </div>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Find my booking
        </Button>
      </form>

      {booking && (
        <div className="mt-6 space-y-3 rounded-2xl border bg-muted/40 p-5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Rooms</span>
            <div className="text-right font-medium">{booking.rooms?.length ? booking.rooms.map(room => <p key={room.name}>{room.name} &middot; {room.guests} guests</p>) : booking.roomName}</div>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Dates</span>
            <span className="font-medium">
              {formatDisplayDate(booking.checkIn)} – {formatDisplayDate(booking.checkOut)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Status</span>
            <span className="font-medium">{booking.paymentStatus}</span>
          </div>
          <div className="flex justify-between border-t pt-2">
            <span className="text-muted-foreground">Amount paid</span>
            <span className="font-medium">{formatInr(booking.depositAmount)}</span>
          </div>

          {!identityConfirmed && booking.paymentStatus !== "CANCELLED" && <p className="rounded-xl bg-muted px-3 py-2">To manage this reservation, enter the booking ID and phone number together above and select Find my booking.</p>}
          {booking.paymentStatus === "PAID" && booking.balanceDue > 0 && <div className="flex justify-between"><span>Balance at check-in</span><strong>{formatInr(booking.balanceDue)}</strong></div>}
          {booking.paymentStatus === "CANCELLED" ? (
            <p className="rounded-xl bg-secondary/40 px-3 py-2 text-secondary-foreground">
              This booking is cancelled.
              {typeof booking.refundAmount === "number" && booking.refundAmount > 0
                ? ` Refund ${booking.refundStatus === "PROCESSED" ? "processed" : booking.refundStatus === "INITIATED" ? "initiated" : "pending"}: ${formatInr(booking.refundAmount)}.`
                : booking.refundStatus === "MANUAL" ? " Please contact the owner about your refund." : ""}
            </p>
          ) : (
            <>
              {refundPreview && policy && (
                <div className="rounded-xl bg-primary/10 px-3 py-3 text-primary">
                  {refundPreview.isFree ? (
                    <p>
                      Free cancellation — you are {refundPreview.daysUntilCheckIn} day(s) before check-in, at or
                      beyond the {policy.freeCancellationDays}-day free window. Full refund of{" "}
                      {formatInr(refundPreview.refundAmount)}.
                    </p>
                  ) : (
                    <p>
                      You are {refundPreview.daysUntilCheckIn} day(s) before check-in, inside the{" "}
                      {policy.freeCancellationDays}-day free-cancellation window. A {policy.cancellationFeePercent}%
                      fee ({formatInr(refundPreview.feeAmount)}) applies — refund of{" "}
                      {formatInr(refundPreview.refundAmount)}.
                    </p>
                  )}
                </div>
              )}
              {canCancel && (
                <Button
                  variant="destructive"
                  className="w-full"
                  onClick={cancelBooking}
                  disabled={cancelling}
                >
                  {cancelling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Cancel reservation
                </Button>
              )}
            </>
          )}

          {result && (
            <p className="rounded-xl bg-secondary/40 px-3 py-2 text-secondary-foreground">
              Cancelled.{" "}
              {result.refundAmount > 0
                ? result.refundStatus === "PROCESSED" ? `${formatInr(result.refundAmount)} refund processed to your original payment method.` : result.refundedAutomatically
                  ? `₹${result.refundAmount} refund initiated to your original payment method (processing time depends on your payment provider).`
                  : `₹${result.refundAmount} is due back — the owner will refund you manually and confirm on WhatsApp.`
                : "No refund is due as per the cancellation policy."}
            </p>
          )}

          {existingReview && (
            <p className="rounded-xl bg-primary/10 px-3 py-2 text-primary">
              You rated this stay {existingReview.rating}/5. “{existingReview.comment}”
            </p>
          )}

          {canReview && (
            <div className="space-y-3 rounded-xl border bg-card p-4">
              <p className="font-medium">How was your stay?</p>
              <p className="text-xs text-muted-foreground">
                This review is shown on the website as a verified stay. You can also leave a Google review if you
                prefer.
              </p>
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    className={`h-10 w-10 rounded-full border text-sm ${
                      rating === value ? "bg-primary text-primary-foreground" : "bg-card"
                    }`}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <textarea
                className="min-h-[90px] w-full rounded-xl border bg-card px-3 py-2 text-sm"
                placeholder="A few words about the room, the hosts, the sunset…"
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
              <Button className="w-full" onClick={submitReview} disabled={reviewing || comment.trim().length < 4}>
                {reviewing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Publish review
              </Button>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
