"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { formatDayLabel, formatInr } from "@/lib/utils";
import type { CalendarEntry } from "@/lib/owner-calendar";
import { PROPERTY } from "@/lib/constants";
import { WebsiteContentPanel, ReviewsModerationPanel } from "@/components/admin/WebsiteContent";
import { RoomDetailsPanel } from "@/components/admin/RoomDetailsPanel";
import { OperatingModePanel } from "@/components/admin/OperatingModePanel";
import { CalendarActivityPanel } from "@/components/admin/CalendarActivityPanel";
import type { WebsiteOperatingMode } from "@/lib/operating-mode";

type Occupancy = {
  entries?: CalendarEntry[];
  status: "available" | "booked" | "pending" | "blocked";
  bookingId?: string;
  source?: string;
  guestName?: string;
  notes?: string | null;
  bookingNumber?: string;
};

type RoomRow = {
  id: string;
  name: string;
  slug: string;
  basePrice: number;
  occupancy: Record<string, Occupancy>;
  prices: Record<string, number>;
  icalFeeds: {
    id: string;
    otaName: "MMT" | "BOOKING_COM" | "AIRBNB";
    importUrl: string;
    lastSyncedAt: string | null;
    lastError: string | null;
  }[];
};

type BookingRow = {
  id: string;
  bookingNumber: string;
  groupRef?: string | null;
  refundStatus?: string | null;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
  guestCount: number;
  checkIn: string;
  checkOut: string;
  totalAmount: number;
  depositAmount: number;
  balanceDue: number;
  paymentStatus: "PENDING" | "PAID" | "FAILED" | "CANCELLED";
  source: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  notes: string | null;
  whatsappSentAt: string | null;
  whatsappError: string | null;
  emailSentAt: string | null;
  emailError: string | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  refundAmount?: number | null;
  createdAt: string;
  invoiceIssuedAt?: string | null;
  blocksInventory: boolean;
  roomName: string;
};

const STATUS_CLASS: Record<Occupancy["status"], string> = {
  available: "bg-emerald-50 hover:bg-emerald-100",
  booked: "bg-rose-200 text-rose-950",
  pending: "bg-amber-200",
  blocked: "bg-stone-400 text-white",
};

type Tab = "inventory" | "rooms" | "rates" | "website" | "bookings" | "ota";

function copy(value: string) {
  navigator.clipboard.writeText(value);
  toast.success("Copied");
}

export function AdminDashboard({ initialTab = "inventory" }: { initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [inspected, setInspected] = useState<{ room: string; date: string; entries: CalendarEntry[] } | null>(null);
  const [month, setMonth] = useState(() => format(new Date(), "yyyy-MM"));
  const [days, setDays] = useState<string[]>([]);
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [bookingQuery, setBookingQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [websiteMode, setWebsiteMode] = useState<WebsiteOperatingMode | null>(null);
  const loadVersion = useRef(0);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  async function load(nextMonth = month, query = bookingQuery) {
    const version = ++loadVersion.current;
    setLoading(true);
    setDays([]);
    setRooms([]);
    try {
      const [calRes, bookRes] = await Promise.all([
        fetch(`/api/admin/calendar?month=${nextMonth}`),
        fetch(`/api/admin/bookings?q=${encodeURIComponent(query)}`),
      ]);
      const cal = await calRes.json().catch(() => ({}));
      const book = await bookRes.json().catch(() => ({}));
      if (version !== loadVersion.current) return;
      if (!bookRes.ok) toast.error(book.error || "Could not load bookings and invoices.");
      if (!calRes.ok) {
        toast.error(cal.error ?? "Could not load calendar. Tables may not exist yet.");
        return;
      }
      setDays(cal.days ?? []);
      setRooms(cal.rooms ?? []);
      setBookings(book.bookings ?? []);
    } catch {
      toast.error("Could not load the owner desk.");
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  async function toggleBlock(room: RoomRow, date: string) {
    const current = room.occupancy[date];
    const blocked = current?.status !== "blocked";
    const res = await fetch("/api/admin/block", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: room.id, date, blocked }),
    });
    if (!res.ok) {
      toast.error("Could not update block");
      return;
    }
    await load();
  }

  async function cancelInspectedEntry(entry: CalendarEntry) {
    if (entry.source.startsWith("ICAL_")) return;
    if (!window.confirm(`Cancel ${entry.bookingNumber} for its entire stay? If it belongs to a group, the whole group will be cancelled. Any refund needs review. Independent reservations will remain.`)) return;
    try {
      const res = await fetch("/api/admin/bookings", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.bookingId, paymentStatus: "CANCELLED" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(data.error || "Could not cancel this reservation."); return; }
      setInspected(null);
      toast.success("Selected reservation cancelled. Check remaining blocks and any refund due.");
      await load();
    } catch { toast.error("Could not update this reservation. Refresh before trying again."); }
  }

  // Cancels a guest booking (or clears a stale OTA hold) straight from the
  // calendar cell — the room frees up immediately once cancelled.
  async function cancelOccupiedCell(room: RoomRow, date: string) {
    const cell = room.occupancy[date];
    if (!cell?.bookingId) return;
    const isOta = cell.source?.startsWith("ICAL_");
    if (isOta) { toast.info("This reservation is managed by its OTA. Make changes there, then synchronize calendars."); return; }
    const label = `${cell.source ?? ""}${cell.guestName ? ` · ${cell.guestName}` : ""}${cell.notes ? ` · ${cell.notes}` : ""}`;
    const message = isOta
      ? `${label}\n\nThis night is held by an OTA calendar sync. Only clear it here if you have already cancelled the reservation on that OTA — otherwise it will just re-sync on the next pull.\n\nClear this hold and free the room?`
      : `${label}\n\nCancel this booking and free the room for ${date}? This cannot be undone from here.`;
    if (!window.confirm(message)) return;

    const res = await fetch("/api/admin/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: cell.bookingId, paymentStatus: "CANCELLED" }),
    });
    if (!res.ok) {
      toast.error("Could not cancel that booking");
      return;
    }
    toast.success("Booking cancelled and room freed");
    await load();
  }

  function handleCellClick(room: RoomRow, date: string, shiftKey: boolean) {
    if (shiftKey) {
      saveDayPrice(room, date);
      return;
    }
    const entries = room.occupancy[date]?.entries ?? [];
    if (entries.length > 1 || entries.some(entry => entry.source.startsWith("ICAL_"))) {
      setInspected({ room: room.name, date, entries });
      return;
    }
    const status = room.occupancy[date]?.status ?? "available";
    if (status === "booked" || status === "pending") {
      cancelOccupiedCell(room, date);
      return;
    }
    toggleBlock(room, date);
  }

  async function saveDayPrice(room: RoomRow, date: string) {
    const value = window.prompt(`Rate for ${room.name} on ${date}`, String(room.prices[date] ?? room.basePrice));
    if (!value) return;
    const customPrice = Number(value);
    if (!Number.isFinite(customPrice)) return;
    const res = await fetch("/api/admin/prices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: room.id, date, customPrice, note: "Admin day edit" }),
    });
    if (!res.ok) {
      toast.error("Could not save price");
      return;
    }
    toast.success("Nightly rate saved");
    await load();
  }

  async function saveFeed(roomId: string, otaName: RoomRow["icalFeeds"][number]["otaName"], importUrl: string) {
    const res = await fetch("/api/admin/ical-feeds", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId, otaName, importUrl }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error("Could not save iCal URL");
      return;
    }
    if (data.syncError) {
      toast.error(`Saved, but pull failed: ${data.syncError}`);
    } else if (data.sync?.skipped) {
      toast.info("Calendar URL saved. Synchronization will resume after Showcase mode.");
    } else {
      const imported = data.sync?.imported ?? 0;
      const released = data.sync?.released ?? 0;
      if (data.sync?.errors?.length) toast.error("Saved with calendar conflicts. Check OTA sync.");
      else toast.success(`Saved: ${imported} reservations, ${released} released`);
    }
    await load();
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.href = "/admin/login";
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "inventory", label: "Calendar" },
    { id: "rooms", label: "Room details & amenities" },
    { id: "rates", label: "Room prices" },
    { id: "website", label: "Website copy" },
    { id: "bookings", label: "Bookings & invoices" },
    { id: "ota", label: "OTA sync" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl">Owner desk</h1>
          <p className="text-sm text-muted-foreground">
            Rename rooms and edit amenities under <strong>Room details &amp; amenities</strong>, change rates under{" "}
            <strong>Room prices</strong>, and manage house policies, property details and UPI payments elsewhere
            below.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => { setTab("bookings"); setTimeout(() => document.getElementById("generate-invoice")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}>Generate walk-in invoice</Button>
          <Input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="w-44" />
          <Button variant="outline" onClick={() => load(month)} disabled={loading}>
            Refresh
          </Button>
          <Button
            variant="secondary"
            disabled={websiteMode === "SHOWCASE"}
            onClick={async () => {
              const res = await fetch("/api/admin/sync-ical", { method: "POST" });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                toast.error(data.error ?? "Sync failed");
                return;
              }
              const results = Array.isArray(data.results) ? data.results : [];
              const failed = results.filter((item: { ok?: boolean; errors?: string[] }) => item.ok === false || Boolean(item.errors?.length));
              const released = results.reduce((sum: number, item: { released?: number }) => sum + (item.released ?? 0), 0);
              const imported = results.reduce(
                (sum: number, item: { imported?: number }) => sum + (item.imported ?? 0),
                0,
              );
              if (failed.length) {
                toast.error(
                  `Pulled with ${failed.length} error${failed.length === 1 ? "" : "s"}. Check OTA sync for details.`,
                );
              } else {
                toast.success(`OTA sync complete: ${imported} reservations, ${released} released`);
              }
              await load(month);
            }}
          >
            {websiteMode === "SHOWCASE" ? "OTA sync paused" : "Pull OTA dates"}
          </Button>
          <Button variant="ghost" onClick={logout}>
            Log out
          </Button>
        </div>
      </div>

      <OperatingModePanel onModeChange={setWebsiteMode} />

      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => (
          <Button key={item.id} variant={tab === item.id ? "default" : "outline"} onClick={() => setTab(item.id)}>
            {item.label}
          </Button>
        ))}
      </div>

      {loading && rooms.length === 0 ? (
        <p className="text-sm text-muted-foreground">Loading calendar…</p>
      ) : null}

      {tab === "inventory" && (
        <section className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Use Generate walk-in invoice above to bill a guest and reserve a room. Tap an empty cell for a calendar-only hold. Tap an OTA or conflict cell to inspect every reservation. Imported OTA reservations are read-only. Shift-tap any cell to set that night’s rate.
          </p>
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="min-w-[900px] w-full text-xs">
              <thead>
                <tr className="border-b bg-muted/60">
                  <th className="sticky left-0 z-10 bg-muted/80 p-3 text-left">Room</th>
                  {days.map((day) => (
                    <th key={day} className="p-2 font-medium">
                      {formatDayLabel(day)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rooms.map((room) => (
                  <tr key={room.id} className="border-b">
                    <td className="sticky left-0 z-10 min-w-[180px] bg-card p-3">
                      <div className="font-medium">{room.name}</div>
                      <div className="text-muted-foreground">Base {formatInr(room.basePrice)}</div>
                    </td>
                    {days.map((day) => {
                      const cell = room.occupancy[day] ?? { status: "available" as const };
                      return (
                        <td key={day} className="p-1">
                          <button
                            type="button"
                            title={`${cell.status}${cell.source ? ` · ${cell.source}` : ""}${cell.guestName ? ` · ${cell.guestName}` : ""}${cell.notes ? ` · ${cell.notes}` : ""}`}
                            onClick={(event) => handleCellClick(room, day, event.shiftKey)}
                            className={`flex h-14 w-14 flex-col items-center justify-center rounded-lg ${cell.entries && cell.entries.length > 1 ? "bg-red-700 text-white ring-2 ring-red-900" : STATUS_CLASS[cell.status]}`}
                          >
                            <span className="font-medium">
                              {formatInr(room.prices[day] ?? room.basePrice).replace("₹", "")}
                            </span>
                            <span className="text-[10px] uppercase">
                              {cell.entries && cell.entries.length > 1 ? `${cell.entries.length} overlap` : cell.status === "available" ? "" : cell.status}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Dialog open={Boolean(inspected)} onOpenChange={open => { if (!open) setInspected(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{inspected?.room} &middot; {inspected?.date}</DialogTitle>
            <DialogDescription>Every independent reservation below blocks this night. Changing one does not release the others.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            {inspected?.entries.map(entry => <div key={entry.bookingId} className="rounded-xl border p-4 text-sm">
              <p className="font-medium">{entry.bookingNumber} &middot; {entry.source}</p>
              <p>{entry.guestName}</p>
              {entry.notes && <p className="mt-1 text-muted-foreground">{entry.notes}</p>}
              <p className="mt-2 text-muted-foreground">{entry.source.startsWith("ICAL_") ? "Managed by the originating OTA. Make changes there, then sync calendars." : "Local owner blocks do not publish to OTAs. Cancelling a direct booking withdraws its own exported event, subject to OTA refresh."}</p>
              {!entry.source.startsWith("ICAL_") && <Button variant="outline" className="mt-3" onClick={() => cancelInspectedEntry(entry)}>Cancel this reservation or block</Button>}
            </div>)}
          </div>
        </DialogContent>
      </Dialog>

      {tab === "rooms" && (
        <div className="grid gap-6 lg:grid-cols-1">
          <RoomDetailsPanel />
        </div>
      )}

      {tab === "rates" && (
        <RatesPanel rooms={rooms} onSaved={() => load(month)} />
      )}

      {tab === "website" && (
        <div className="space-y-6">
          <WebsiteContentPanel />
          <ReviewsModerationPanel />
        </div>
      )}

      {tab === "bookings" && (
        <div className="space-y-4">
          <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void load(month); }}>
            <Input aria-label="Search bookings and invoices" placeholder="Search name, booking number, phone or email" value={bookingQuery} onChange={(event) => setBookingQuery(event.target.value)} />
            <Button type="submit" variant="outline">Search</Button>
            <Button type="button" variant="ghost" onClick={() => { setBookingQuery(""); void load(month, ""); }}>Clear</Button>
          </form>
          <BookingsPanel bookings={bookings} rooms={rooms} onSaved={() => load(month)} />
        </div>
      )}

      {tab === "ota" && (
        <>
          <CalendarActivityPanel />
          <OtaPanel rooms={rooms} origin={origin} onSaveFeed={saveFeed} />
        </>
      )}
    </div>
  );
}

function DepositSettingsPanel() {
  const [depositPercent, setDepositPercent] = useState<number | null>(null);
  const [draft, setDraft] = useState("100");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.depositPercent === "number") {
          setDepositPercent(data.depositPercent);
          setDraft(String(data.depositPercent));
        }
      })
      .catch(() => {});
  }, []);

  async function save() {
    const value = Number(draft);
    if (!Number.isFinite(value) || value < 1 || value > 100) {
      toast.error("Enter a percentage between 1 and 100");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ depositPercent: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not save");
        return;
      }
      setDepositPercent(data.depositPercent);
      toast.success(
        data.depositPercent >= 100
          ? "Guests will pay 100% online to book"
          : `Guests now pay ${data.depositPercent}% online — the rest at check-in`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="font-serif text-2xl">Advance payment</h2>
      <p className="text-sm text-muted-foreground">
        How much of the total stay a guest must pay online to confirm the booking. The rest is collected at
        check-in. Set to 100 to require full payment upfront, like before.
      </p>
      <div className="flex items-end gap-3">
        <div>
          <Label>Advance %</Label>
          <Input
            type="number"
            min={1}
            max={100}
            className="mt-1 w-28"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <Button onClick={save} disabled={saving}>
          Save
        </Button>
        {depositPercent !== null && (
          <span className="text-sm text-muted-foreground">
            Currently: {depositPercent}% online{depositPercent < 100 ? ", rest at check-in" : ""}
          </span>
        )}
      </div>
    </section>
  );
}

function CancellationSettingsPanel() {
  const [freeCancellationDays, setFreeCancellationDays] = useState<number | null>(null);
  const [cancellationFeePercent, setCancellationFeePercent] = useState<number | null>(null);
  const [daysDraft, setDaysDraft] = useState("3");
  const [feeDraft, setFeeDraft] = useState("25");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.freeCancellationDays === "number") {
          setFreeCancellationDays(data.freeCancellationDays);
          setDaysDraft(String(data.freeCancellationDays));
        }
        if (typeof data.cancellationFeePercent === "number") {
          setCancellationFeePercent(data.cancellationFeePercent);
          setFeeDraft(String(data.cancellationFeePercent));
        }
      })
      .catch(() => {});
  }, []);

  async function save() {
    const days = Number(daysDraft);
    const fee = Number(feeDraft);
    if (!Number.isFinite(days) || days < 0 || days > 30) {
      toast.error("Enter a free-cancellation window between 0 and 30 days");
      return;
    }
    if (!Number.isFinite(fee) || fee < 0 || fee > 100) {
      toast.error("Enter a cancellation fee between 0 and 100%");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freeCancellationDays: days, cancellationFeePercent: fee }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not save");
        return;
      }
      setFreeCancellationDays(data.freeCancellationDays);
      setCancellationFeePercent(data.cancellationFeePercent);
      toast.success("Cancellation policy saved");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="font-serif text-2xl">Cancellation policy</h2>
      <p className="text-sm text-muted-foreground">
        Guests can cancel their own booking at <code>/manage-booking</code>. If they cancel at least this many days
        before check-in, they get a full refund. Closer than that, this fee is deducted and the rest refunded
        (automatically via Razorpay when possible).
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <Label>Free cancellation (days before check-in)</Label>
          <Input
            type="number"
            min={0}
            max={30}
            className="mt-1 w-40"
            value={daysDraft}
            onChange={(event) => setDaysDraft(event.target.value)}
          />
        </div>
        <div>
          <Label>Late cancellation fee (%)</Label>
          <Input
            type="number"
            min={0}
            max={100}
            className="mt-1 w-32"
            value={feeDraft}
            onChange={(event) => setFeeDraft(event.target.value)}
          />
        </div>
        <Button onClick={save} disabled={saving}>
          Save
        </Button>
        {freeCancellationDays !== null && cancellationFeePercent !== null && (
          <span className="text-sm text-muted-foreground">
            Currently: free up to {freeCancellationDays}d before check-in, {cancellationFeePercent}% fee after that
          </span>
        )}
      </div>
    </section>
  );
}

function RatesPanel({ rooms, onSaved }: { rooms: RoomRow[]; onSaved: () => Promise<void> }) {
  const [drafts, setDrafts] = useState<Record<string, number>>({});
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rangePrice, setRangePrice] = useState("");
  const [rangeRoom, setRangeRoom] = useState(rooms[0]?.id ?? "");
  const [note, setNote] = useState("Weekend / holiday surge");

  useEffect(() => {
    setDrafts(Object.fromEntries(rooms.map((room) => [room.id, room.basePrice])));
    if (!rangeRoom && rooms[0]) setRangeRoom(rooms[0].id);
  }, [rooms, rangeRoom]);

  async function saveBase(roomId: string) {
    const res = await fetch("/api/admin/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId, basePrice: drafts[roomId] }),
    });
    if (!res.ok) {
      toast.error("Could not save base rate");
      return;
    }
    toast.success("Base rate updated for new bookings");
    await onSaved();
  }

  async function saveRange() {
    if (!rangeRoom || !from || !to || !rangePrice) {
      toast.error("Pick a room, dates and a rate");
      return;
    }
    const res = await fetch("/api/admin/prices/range", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomId: rangeRoom,
        from,
        to,
        customPrice: Number(rangePrice),
        note,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error ?? "Could not save range");
      return;
    }
    toast.success(`Updated ${data.nights} night(s)`);
    await onSaved();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <DepositSettingsPanel />
      <CancellationSettingsPanel />
      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">Everyday base rate</h2>
        <p className="text-sm text-muted-foreground">
          This is what guests pay every night by default — no automatic weekend surge is applied. Use “Special
          dates” below for weekends, holidays or events. Save each room after you edit it.
        </p>
        {rooms.map((room) => (
          <div key={room.id} className="flex flex-wrap items-end gap-3 border-b pb-4">
            <div className="min-w-[180px] flex-1">
              <Label>{room.name}</Label>
              <Input
                type="number"
                className="mt-1"
                value={drafts[room.id] ?? room.basePrice}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [room.id]: Number(event.target.value) }))
                }
              />
            </div>
            <Button onClick={() => saveBase(room.id)}>Save</Button>
          </div>
        ))}
      </section>
      <section className="space-y-4 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">Special dates</h2>
        <p className="text-sm text-muted-foreground">
          Use this for weekends, Paragliding World Cup, or Diwali. Inclusive of both dates.
        </p>
        <div>
          <Label>Room</Label>
          <select
            className="mt-1 h-11 w-full rounded-xl border bg-card px-3 text-sm"
            value={rangeRoom}
            onChange={(event) => setRangeRoom(event.target.value)}
          >
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>From</Label>
            <Input type="date" className="mt-1" value={from} onChange={(event) => setFrom(event.target.value)} />
          </div>
          <div>
            <Label>To</Label>
            <Input type="date" className="mt-1" value={to} onChange={(event) => setTo(event.target.value)} />
          </div>
        </div>
        <div>
          <Label>Nightly rate (₹)</Label>
          <Input type="number" className="mt-1" value={rangePrice} onChange={(event) => setRangePrice(event.target.value)} />
        </div>
        <div>
          <Label>Note</Label>
          <Input className="mt-1" value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
        <Button onClick={saveRange}>Apply to those nights</Button>
      </section>
    </div>
  );
}

type InvoiceCalendarChoice = {
  id: string;
  guestName: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
};

function InvoiceCalendarDialog({ invoice, onClose, onBlocked }: {
  invoice: InvoiceCalendarChoice | null;
  onClose: () => void;
  onBlocked: () => Promise<void>;
}) {
  const [blocking, setBlocking] = useState(false);
  const [replaceManualBlocks, setReplaceManualBlocks] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setError(""); setReplaceManualBlocks(false); }, [invoice?.id]);
  async function block() {
    if (!invoice || blocking) return;
    setBlocking(true);
    setError("");
    try {
      const res = await fetch("/api/admin/bookings", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: invoice.id, blockInvoiceCalendar: true, replaceManualBlocks }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Could not block dates. Invoice is saved."); return; }
      toast.success("Room reserved and calendar blocked");
      onClose();
      await onBlocked();
    } catch {
      setError("Could not confirm the calendar update. The invoice is saved. Refresh before retrying.");
    } finally {
      setBlocking(false);
    }
  }
  return (
    <Dialog open={Boolean(invoice)} onOpenChange={open => { if (!open && !blocking) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Block calendar for this invoice?</DialogTitle>
          <DialogDescription>The invoice has been saved. Reserve the room for the guest, or keep it as an invoice only.</DialogDescription>
        </DialogHeader>
        {invoice && <div className="rounded-xl bg-muted p-3 text-sm">
          <p className="font-semibold">{invoice.guestName} &middot; {invoice.roomName}</p>
          <p>{invoice.checkIn} to {invoice.checkOut} (checkout day is free)</p>
        </div>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={replaceManualBlocks} onChange={event => setReplaceManualBlocks(event.target.checked)} /> Replace fully contained manual calendar holds</label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={block} disabled={blocking}>{blocking ? "Blocking..." : "Yes, block calendar"}</Button>
          <Button variant="outline" disabled={blocking} onClick={onClose}>Invoice only</Button>
          {invoice && <Button variant="ghost" asChild><a href={`/admin/invoice/${invoice.id}`} target="_blank" rel="noopener noreferrer">View / print invoice</a></Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function InvoiceForm({ rooms, onSaved }: { rooms: RoomRow[]; onSaved: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [choice, setChoice] = useState<InvoiceCalendarChoice | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setSaving(true);
    try {
      const res = await fetch("/api/admin/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, existingReservation: values.existingReservation === "on" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Invoice creation failed");
        return;
      }
      setCreatedId(data.id);
      if (!data.blocksInventory) setChoice({
        id: data.id, guestName: String(values.guestName),
        roomName: rooms.find(room => room.id === values.roomId)?.name ?? "Room",
        checkIn: String(values.checkIn), checkOut: String(values.checkOut),
      });
      form.reset();
      toast.success(data.blocksInventory ? "Invoice generated for the existing reservation" : "Invoice generated");
      await onSaved();
    } catch {
      toast.error("Could not create invoice");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form id="generate-invoice" onSubmit={submit} className="scroll-mt-24 space-y-4 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">Generate walk-in / offline invoice</h2>
        <p className="text-sm text-muted-foreground">Enter the guest, room, stay dates and amount received. Past dates are allowed; the invoice is issued today. After saving, choose whether to block the calendar.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-sm">Guest name<Input name="guestName" required minLength={2} maxLength={80} /></label>
          <label className="space-y-1 text-sm">Phone (optional)<Input name="guestPhone" type="tel" maxLength={20} /></label>
          <label className="space-y-1 text-sm">Email (optional)<Input name="guestEmail" type="email" /></label>
          <label className="space-y-1 text-sm">Room<select name="roomId" required className="h-10 w-full rounded-md border bg-background px-3"><option value="">Select room</option>{rooms.map(room => <option key={room.id} value={room.id}>{room.name}</option>)}</select></label>
          <label className="space-y-1 text-sm">Check-in<Input name="checkIn" required type="date" /></label>
          <label className="space-y-1 text-sm">Check-out<Input name="checkOut" required type="date" /></label>
          <label className="space-y-1 text-sm">Guests<Input name="guestCount" required type="number" min={1} max={8} defaultValue={1} /></label>
          <label className="space-y-1 text-sm">Total (INR)<Input name="totalAmount" required type="number" min={0} max={2000000} /></label>
          <label className="space-y-1 text-sm">Amount received (INR)<Input name="depositAmount" required type="number" min={0} defaultValue={0} /></label>
          <label className="space-y-1 text-sm sm:col-span-2">Notes (optional)<Input name="notes" maxLength={400} /></label>
        </div>
        <label className="flex items-center gap-2 text-sm"><input name="existingReservation" type="checkbox" /> Invoice an existing confirmed reservation with exactly these room and stay dates</label>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={saving || !rooms.length}>{saving ? "Generating..." : "Generate invoice"}</Button>
          {createdId && <Button asChild variant="outline"><a href={`/admin/invoice/${createdId}`} target="_blank" rel="noopener noreferrer">View / print generated invoice</a></Button>}
        </div>
      </form>
      <InvoiceCalendarDialog invoice={choice} onClose={() => setChoice(null)} onBlocked={onSaved} />
    </>
  );
}

function BookingsPanel({
  bookings,
  rooms,
  onSaved,
}: {
  bookings: BookingRow[];
  rooms: RoomRow[];
  onSaved: () => Promise<void>;
}) {
  const [calendarChoice, setCalendarChoice] = useState<InvoiceCalendarChoice | null>(null);

  async function updateStatus(id: string, paymentStatus: BookingRow["paymentStatus"]) {
    const res = await fetch("/api/admin/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, paymentStatus }),
    });
    if (!res.ok) {
      toast.error("Could not update payment");
      return;
    }
    toast.success("Payment status saved");
    await onSaved();
  }

  async function saveNote(booking: BookingRow) {
    const notes = window.prompt("Internal note / UTR / walk-in detail", booking.notes ?? "") ?? undefined;
    if (notes === undefined) return;
    const razorpayPaymentId =
      window.prompt("Razorpay payment id (optional)", booking.razorpayPaymentId ?? "") || undefined;
    const res = await fetch("/api/admin/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: booking.id, notes, razorpayPaymentId }),
    });
    if (!res.ok) {
      toast.error("Could not save");
      return;
    }
    toast.success("Transaction details updated");
    await onSaved();
  }

  async function issueInvoice(booking: BookingRow) {
    const res = await fetch("/api/admin/bookings", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: booking.id, issueInvoice: true }),
    });
    if (!res.ok) {
      toast.error("Could not issue invoice");
      return;
    }
    toast.success("Invoice issued with today's date");
    await onSaved();
  }

  async function recordManualRefund(booking: BookingRow) {
    const value = window.prompt("Amount actually returned to the guest (INR). Check the gateway first to avoid a duplicate refund.", String(booking.refundAmount ?? 0));
    if (value === null || !value.trim()) return;
    const manualRefundAmount = Number(value);
    if (!Number.isInteger(manualRefundAmount) || manualRefundAmount < 0) return;
    if (!window.confirm("Confirm this refund has already been completed. This records the refund.")) return;
    const res = await fetch("/api/admin/bookings", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: booking.id, manualRefundAmount }),
    });
    if (!res.ok) { toast.error("Could not record refund. Check the amount and reservation status."); return; }
    toast.success("Refund recorded");
    await onSaved();
  }

  async function recordPayment(booking: BookingRow) {
    const amount = window.prompt("Total amount received so far (INR)", String(booking.depositAmount));
    if (amount === null || !amount.trim()) return;
    const depositAmount = Number(amount);
    if (!Number.isInteger(depositAmount) || depositAmount < 0 || depositAmount > booking.totalAmount) {
      toast.error("Enter an amount between zero and the invoice total");
      return;
    }
    const res = await fetch("/api/admin/bookings", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: booking.id, depositAmount }),
    });
    if (!res.ok) {
      toast.error("Could not record payment");
      return;
    }
    toast.success("Payment recorded");
    await onSaved();
  }

  async function cancelBooking(booking: BookingRow) {
    if (
      !window.confirm(
        `Cancel booking ${booking.bookingNumber} for ${booking.guestName} (${booking.checkIn} → ${booking.checkOut})? This frees the room, or all rooms in the same group reservation, and cannot be undone from here.`,
      )
    ) {
      return;
    }
    await updateStatus(booking.id, "CANCELLED");
  }

  return (
    <section className="space-y-5">
      <InvoiceForm rooms={rooms} onSaved={onSaved} />
      <InvoiceCalendarDialog invoice={calendarChoice} onClose={() => setCalendarChoice(null)} onBlocked={onSaved} />
      <p className="text-sm text-muted-foreground">
        Direct bookings and owner-issued invoices show up below. Other OTA bookings
        imported from Airbnb/MMT/Booking.com appear as blocks on the Calendar tab — tap a booked cell there to see
        who it is or to cancel it.
      </p>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="min-w-[1080px] w-full text-sm">
          <thead className="bg-muted/60 text-left">
            <tr>
              <th className="p-3">Booking</th>
              <th className="p-3">Guest</th>
              <th className="p-3">Stay</th>
              <th className="p-3">Amount</th>
              <th className="p-3">Status</th>
              <th className="p-3">Payment ids</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {bookings.map((booking) => (
              <tr key={booking.id} className="border-t">
                <td className="p-3">
                  <div className="font-medium">{booking.bookingNumber}</div>
                  {booking.groupRef && <div className="text-xs text-muted-foreground">Group: {booking.groupRef}</div>}
                  {booking.refundStatus && <div className="text-xs text-muted-foreground">Refund: {booking.refundStatus}</div>}
                  <div className="text-xs text-muted-foreground">
                    {booking.roomName} · {booking.source}
                  </div>
                </td>
                <td className="p-3">
                  {booking.guestName}
                  <div className="text-xs text-muted-foreground">{booking.guestPhone}</div>
                  {booking.guestEmail ? (
                    <div className="text-xs text-muted-foreground">{booking.guestEmail}</div>
                  ) : null}
                </td>
                <td className="p-3">
                  {booking.checkIn} → {booking.checkOut}
                </td>
                <td className="p-3">
                  {formatInr(booking.totalAmount)}
                  {booking.balanceDue > 0 ? (
                    <div className="text-xs text-muted-foreground">
                      Paid {formatInr(booking.depositAmount)} · Due {formatInr(booking.balanceDue)} at check-in
                    </div>
                  ) : null}
                  {booking.paymentStatus === "CANCELLED" && booking.cancelledBy ? (
                    <div className="text-xs text-muted-foreground">
                      Cancelled by {booking.cancelledBy.toLowerCase()}
                      {typeof booking.refundAmount === "number" && booking.refundAmount > 0
                        ? ` · Refund ${formatInr(booking.refundAmount)}`
                        : ""}
                    </div>
                  ) : null}
                </td>
                <td className="p-3">
                  <select
                    className="h-9 rounded-lg border bg-card px-2 text-xs"
                    value={booking.paymentStatus}
                    onChange={(event) =>
                      updateStatus(booking.id, event.target.value as BookingRow["paymentStatus"])
                    }
                  >
                    {!booking.invoiceIssuedAt && <option value="PENDING">PENDING</option>}
                    <option value="PAID">{booking.invoiceIssuedAt ? booking.blocksInventory ? "CONFIRMED" : "INVOICE ONLY" : "PAID"}</option>
                    <option value="FAILED">FAILED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </td>
                <td className="p-3 text-xs text-muted-foreground">
                  <div>Order {booking.razorpayOrderId ?? "—"}</div>
                  <div>Pay {booking.razorpayPaymentId ?? "—"}</div>
                  <div>
                    WhatsApp{" "}
                    {booking.whatsappSentAt
                      ? "sent"
                      : booking.whatsappError
                        ? "failed"
                        : "not sent"}
                  </div>
                  <div>
                    Email{" "}
                    {booking.emailSentAt
                      ? "sent"
                      : booking.guestEmail
                        ? booking.emailError
                          ? "failed"
                          : "not sent"
                        : "not given"}
                  </div>
                  {booking.whatsappError ? (
                    <div className="mt-1 text-destructive">{booking.whatsappError}</div>
                  ) : null}
                  {booking.emailError ? (
                    <div className="mt-1 text-destructive">{booking.emailError}</div>
                  ) : null}
                  {booking.notes ? <div className="mt-1">{booking.notes}</div> : null}
                </td>
                <td className="p-3">
                  <div className="flex flex-col gap-2">
                    {booking.invoiceIssuedAt && (
                      <Button size="sm" variant="outline" asChild>
                        <a href={`/admin/invoice/${booking.id}`} target="_blank" rel="noopener noreferrer">View / print invoice</a>
                      </Button>
                    )}
                    {booking.invoiceIssuedAt && !booking.blocksInventory && booking.paymentStatus === "PAID" && <Button size="sm" onClick={() => setCalendarChoice({ id: booking.id, guestName: booking.guestName, roomName: booking.roomName, checkIn: booking.checkIn, checkOut: booking.checkOut })}>Block calendar</Button>}
                    {!booking.invoiceIssuedAt && booking.paymentStatus === "PAID" && <Button size="sm" variant="outline" onClick={() => issueInvoice(booking)}>Issue invoice</Button>}
                    {booking.invoiceIssuedAt && !booking.groupRef && !booking.razorpayPaymentId && booking.paymentStatus !== "CANCELLED" && <Button size="sm" variant="outline" onClick={() => recordPayment(booking)}>Record payment</Button>}
                    {booking.paymentStatus === "CANCELLED" && booking.refundStatus === "MANUAL" && <Button size="sm" variant="outline" onClick={() => recordManualRefund(booking)}>Record completed refund</Button>}
                    <Button size="sm" variant="outline" onClick={() => saveNote(booking)}>
                      Edit details
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!booking.blocksInventory || booking.paymentStatus !== "PAID"}
                      onClick={async () => {
                        const res = await fetch("/api/admin/notify-whatsapp", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ id: booking.id }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) {
                          toast.error(data.error ?? "WhatsApp send failed");
                          await onSaved();
                          return;
                        }
                        toast.success(
                          data.emailSent
                            ? "WhatsApp and email sent"
                            : data.emailSkipped
                              ? "WhatsApp sent (guest had no email)"
                              : "WhatsApp sent",
                        );
                        await onSaved();
                      }}
                    >
                      Send WhatsApp / email
                    </Button>
                    {booking.paymentStatus !== "CANCELLED" && (
                      <Button size="sm" variant="destructive" onClick={() => cancelBooking(booking)}>
                        {booking.blocksInventory ? "Cancel & unblock" : "Void invoice"}
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!bookings.length && (
              <tr>
                <td className="p-6 text-muted-foreground" colSpan={7}>
                  No matching bookings or invoices.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function OtaPanel({
  rooms,
  origin,
  onSaveFeed,
}: {
  rooms: RoomRow[];
  origin: string;
  onSaveFeed: (roomId: string, otaName: RoomRow["icalFeeds"][number]["otaName"], importUrl: string) => Promise<void>;
}) {
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">How two-way calendar sync works</h2>
        <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm text-muted-foreground">
          <li>
            Each outgoing room calendar contains only confirmed guest bookings made on this website. OTA reservations imported
            below block dates on this website but are not republished to other OTAs; owner blocks also stay local.
            Cancelling a website booking removes its event from the outgoing feeds. An OTA may interpret removed events as available dates,
            so reconcile urgent changes directly at the OTA.
          </li>
          <li>
            Each OTA also gives you an export .ics URL. Paste it below and tap <strong>Save import</strong> — that
            also pulls their dates immediately. Use <strong>Pull OTA dates</strong> at the top any time you want an
            instant refresh of all rooms. Calendar use also refreshes feeds older than 15 minutes. A background job pulls once a day automatically (our free hosting
            plan only allows daily automatic jobs — use the Pull button above whenever you want it sooner).
          </li>
          <li>
            We cannot see inside the OTA&apos;s own system, so we cannot confirm they have pulled our calendar — that
            depends on how often each OTA refreshes on their side. If a guest ever books the same night on two
            platforms, our sync detects the overlap and texts you (and the developer) a “double-booking risk” alert
            on WhatsApp while retaining both reservations, so you can resolve the conflict without losing availability records.
          </li>
          <li>
            Google already lists the house as{" "}
            <a className="underline" href={PROPERTY.googleListingUrl} target="_blank" rel="noreferrer">
              Sunset Point Home Stay And Food Corner
            </a>
            , Vill Kotli, {PROPERTY.phone}. After this site is live, add the URL in Google Business Profile → Website,
            and later in Google Hotel Center if you want a Book button on Google.
          </li>
        </ol>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <article className="rounded-2xl border bg-card p-4 text-sm">
          <h3 className="font-medium">Airbnb</h3>
          <p className="mt-2 text-muted-foreground">Listing editor → Calendar → Availability settings → Connect to another website.</p>
          <p className="mt-2">Import: paste our export URL. Export: copy Airbnb’s .ics and paste it here as Airbnb.</p>
        </article>
        <article className="rounded-2xl border bg-card p-4 text-sm">
          <h3 className="font-medium">MakeMyTrip / Goibibo</h3>
          <p className="mt-2 text-muted-foreground">
            Partner Hub / extranet → Property → Calendar sync (iCal). The listing is already{" "}
            <a className="underline" href={PROPERTY.mmtUrl} target="_blank" rel="noreferrer">
              live on MMT
            </a>
            .
          </p>
          <p className="mt-2">Import our URL per room. Export MMT’s calendar URL into the MMT field below.</p>
        </article>
        <article className="rounded-2xl border bg-card p-4 text-sm">
          <h3 className="font-medium">Booking.com</h3>
          <p className="mt-2 text-muted-foreground">Extranet → Rates & Availability → Sync calendars → Add calendar connection.</p>
          <p className="mt-2">Same pattern: they import ours, we import theirs.</p>
        </article>
      </div>

      {rooms.map((room) => {
        const exportUrl = `${origin}/api/ical/${room.slug}.ics`;
        return (
          <form
            key={room.id}
            className="grid gap-3 rounded-2xl border bg-card p-4 md:grid-cols-4"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              onSaveFeed(
                room.id,
                form.get("otaName") as RoomRow["icalFeeds"][number]["otaName"],
                String(form.get("importUrl")),
              );
            }}
          >
            <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">{room.name}</div>
              <Button type="button" size="sm" variant="outline" onClick={() => copy(exportUrl)}>
                Copy general export URL
              </Button>
            </div>
            <p className="md:col-span-4 break-all text-xs text-muted-foreground">{exportUrl}</p>
            <div className="md:col-span-4 flex flex-wrap gap-2">
              {(["MMT", "AIRBNB", "BOOKING_COM"] as const).map(channel => (
                <Button key={channel} type="button" size="sm" variant="outline" onClick={() => copy(`${exportUrl}?channel=${channel}`)}>Copy {channel} export URL</Button>
              ))}
            </div>
            <div>
              <Label>OTA</Label>
              <select name="otaName" className="mt-1 h-11 w-full rounded-xl border bg-card px-3 text-sm" defaultValue="MMT">
                <option value="MMT">MakeMyTrip / Goibibo</option>
                <option value="AIRBNB">Airbnb</option>
                <option value="BOOKING_COM">Booking.com</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <Label>Paste their .ics export URL</Label>
              <Input name="importUrl" placeholder="https://..." className="mt-1" required />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Save import
              </Button>
            </div>
            <div className="md:col-span-4 space-y-2 text-xs text-muted-foreground">
              {room.icalFeeds.length === 0 ? (
                <p>No OTA calendars saved for this room yet.</p>
              ) : (
                room.icalFeeds.map((feed) => (
                  <div key={feed.id} className="rounded-xl bg-muted/50 p-3">
                    <div className="font-medium text-foreground">{feed.otaName}</div>
                    <div className="mt-1 break-all">{feed.importUrl}</div>
                    <div className="mt-1">
                      last pull {feed.lastSyncedAt ? format(new Date(feed.lastSyncedAt), "dd MMM HH:mm") : "never"}
                    </div>
                    {feed.lastError ? <div className="mt-1 text-destructive">{feed.lastError}</div> : null}
                  </div>
                ))
              )}
            </div>
          </form>
        );
      })}
    </div>
  );
}
