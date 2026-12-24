import { eachNight, toDateKey } from "./utils";

export type CalendarEntry = {
  status: "booked" | "pending" | "blocked";
  bookingId: string;
  source: string;
  guestName: string;
  notes: string | null;
  bookingNumber: string;
};

export function calendarEntries(days: string[], bookings: {
  id: string; source: string; guestName: string; notes: string | null; bookingNumber: string;
  totalAmount: number; invoiceIssuedAt: Date | null; paymentStatus: string; checkIn: Date; checkOut: Date;
}[]) {
  const entries: Record<string, CalendarEntry[]> = Object.fromEntries(days.map(day => [day, []]));
  for (const booking of bookings) {
    for (const night of eachNight(booking.checkIn, booking.checkOut)) {
      const key = toDateKey(night);
      if (!entries[key]) continue;
      entries[key].push({
        status: booking.source === "MANUAL" && booking.totalAmount === 0 && !booking.invoiceIssuedAt
          ? "blocked" : booking.paymentStatus === "PENDING" ? "pending" : "booked",
        bookingId: booking.id, source: booking.source, guestName: booking.guestName,
        notes: booking.notes, bookingNumber: booking.bookingNumber,
      });
    }
  }
  return entries;
}
