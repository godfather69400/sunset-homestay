"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDisplayDate } from "@/lib/utils";

type CalendarOperation = {
  id: string;
  roomName: string;
  stayDate: string;
  action: "BLOCKED" | "UNBLOCKED";
  origin: "WEBSITE_BOOKING" | "OWNER_BLOCK" | "OWNER_CANCELLATION" | "GUEST_CANCELLATION" | "OTA_SYNC" | "OTA_CANCELLATION";
  sourceOta: "MMT" | "AIRBNB" | "BOOKING_COM" | null;
  destination: "MMT" | "AIRBNB" | "BOOKING_COM" | null;
  occurredAt: string;
};

const CHANNEL_LABELS = {
  MMT: "MakeMyTrip / Goibibo",
  AIRBNB: "Airbnb",
  BOOKING_COM: "Booking.com",
};

const ORIGIN_LABELS: Record<CalendarOperation["origin"], string> = {
  WEBSITE_BOOKING: "Website booking confirmed",
  OWNER_BLOCK: "Owner changed website calendar",
  OWNER_CANCELLATION: "Owner cancelled reservation",
  GUEST_CANCELLATION: "Guest cancelled website booking",
  OTA_SYNC: "Reservation imported",
  OTA_CANCELLATION: "Cancellation imported",
};

function operationChange(operation: CalendarOperation) {
  const action = operation.action === "BLOCKED" ? "Block added" : "Block removed";
  if (!operation.destination) return `${action} on this website`;
  return `${action} in our ${CHANNEL_LABELS[operation.destination]} export feed`;
}

function operationOrigin(operation: CalendarOperation) {
  if (operation.sourceOta) return `${ORIGIN_LABELS[operation.origin]} from ${CHANNEL_LABELS[operation.sourceOta]}`;
  return ORIGIN_LABELS[operation.origin];
}

export function CalendarActivityPanel() {
  const [operations, setOperations] = useState<CalendarOperation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/calendar-activity", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load calendar activity.");
      setOperations(data.operations as CalendarOperation[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load calendar activity.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5" aria-labelledby="calendar-activity-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="calendar-activity-heading" className="font-serif text-2xl">Upcoming calendar activity</h2>
          <p className="mt-1 text-sm text-muted-foreground">Room-night changes only. Past dates are automatically removed.</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}>
          <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading calendar activity…</p>
      ) : operations.length === 0 ? (
        <p className="text-sm text-muted-foreground">No upcoming block or unblock changes have been recorded.</p>
      ) : (
        <ol className="max-h-[28rem] divide-y overflow-y-auto">
          {operations.map(operation => (
            <li key={operation.id} className="grid gap-1 py-3 text-sm sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <p className="font-medium">
                  {operationChange(operation)} · {operation.roomName} · {formatDisplayDate(`${operation.stayDate}T00:00:00+05:30`)}
                </p>
                <p className="text-muted-foreground">
                  Cause: {operationOrigin(operation)}
                </p>
              </div>
              <time className="text-xs text-muted-foreground" dateTime={operation.occurredAt}>
                {new Intl.DateTimeFormat("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: "Asia/Kolkata",
                }).format(new Date(operation.occurredAt))}
              </time>
            </li>
          ))}
        </ol>
      )}
      <p className="text-xs text-muted-foreground">
        Export-feed entries show what this website published, not whether the OTA applied it. Changes made on an OTA first appear here after that OTA&apos;s feed syncs successfully.
      </p>
    </section>
  );
}
