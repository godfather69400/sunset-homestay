"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { WebsiteOperatingMode } from "@/lib/operating-mode";

type FeedStatus = {
  id: string;
  otaName: string;
  roomName: string;
  lastSyncedAt: string | null;
  lastError: string | null;
};

type Status = {
  mode: WebsiteOperatingMode;
  feedsReady: boolean;
  feeds: FeedStatus[];
  pendingCheckouts: number;
  frozenCalendars: number;
};

const MODES: { value: WebsiteOperatingMode; label: string }[] = [
  { value: "LIVE", label: "Live" },
  { value: "ENQUIRY_ONLY", label: "Enquiry only" },
  { value: "SHOWCASE", label: "Showcase" },
];

export function OperatingModePanel({ onModeChange }: {
  onModeChange: (mode: WebsiteOperatingMode | null) => void;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<WebsiteOperatingMode | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/operating-mode");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load the website mode.");
      setStatus(data as Status);
      onModeChange(data.mode as WebsiteOperatingMode);
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : "Could not load the website mode.";
      setError(message);
      onModeChange(null);
    } finally {
      setLoading(false);
    }
  }, [onModeChange]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function changeMode(mode: WebsiteOperatingMode) {
    if (!status || mode === status.mode || saving) return;
    if (mode === "SHOWCASE" && !window.confirm(
      "Pause new online bookings and inbound calendar sync? The site will keep serving saved calendar snapshots. Any OTA changes made while paused will not appear here until synchronization resumes.",
    )) return;

    setSaving(mode);
    setError("");
    try {
      const response = await fetch("/api/admin/operating-mode", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not change website mode.");
      toast.success(mode === "LIVE"
        ? "Live bookings resumed after calendar checks."
        : mode === "ENQUIRY_ONLY"
          ? "Online bookings paused. Calendar synchronization continues."
          : "Showcase mode enabled. New bookings and calendar sync are paused.");
      await refresh();
    } catch (changeError) {
      const message = changeError instanceof Error ? changeError.message : "Could not change website mode.";
      toast.error(message);
      await refresh();
      setError(message);
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5" aria-labelledby="operating-mode-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="operating-mode-heading" className="font-serif text-2xl">Website operating mode</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {status?.mode === "LIVE" && (status.feeds.length === 0
              ? "Guests can book online. No external calendars are connected."
              : status.feedsReady
                ? "Guests can book online. Connected calendars are synchronized."
                : "Guests can book online, but calendar feeds are unhealthy or stale; inventory may be out of date. Switch to Enquiry only until sync recovers.")}
            {status?.mode === "ENQUIRY_ONLY" && (status.feedsReady
              ? "Guests can browse and check dates, but must contact you to book. Calendar sync continues."
              : "Guests can browse and enquire, but calendar feeds are unhealthy or stale. Resolve the warnings before returning to Live.")}
            {status?.mode === "SHOWCASE" && "Online bookings and inbound calendar sync are paused. Saved iCalendar snapshots remain available."}
            {!status && "Loading the saved mode…"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {MODES.map(item => (
            <Button
              key={item.value}
              type="button"
              variant={status?.mode === item.value ? "default" : "outline"}
              disabled={loading || saving !== null || !status || status.mode === item.value ||
                (item.value === "SHOWCASE" && status.pendingCheckouts > 0)}
              onClick={() => void changeMode(item.value)}
            >
              {saving === item.value ? "Updating…" : item.label}
            </Button>
          ))}
        </div>
      </div>
      {status && (
        <div className="space-y-2 text-sm">
          <p>
            {status.pendingCheckouts > 0
              ? `${status.pendingCheckouts} active checkout${status.pendingCheckouts === 1 ? "" : "s"} must finish before Showcase can pause sync.`
              : status.feeds.length === 0
                ? "No external calendar feeds are configured; this site cannot detect bookings missing from an unconnected channel."
                : status.feedsReady
                  ? "Connected calendar feeds are current and have no unresolved warnings."
                  : status.mode === "LIVE"
                    ? "Live bookings are still enabled while calendar feeds are unhealthy or stale. Switch to Enquiry only to stop new online bookings until feeds recover."
                    : status.mode === "SHOWCASE"
                      ? "Calendar synchronization is paused in Showcase. Reconcile feeds after sync resumes before returning to Live."
                      : "Returning to Live will be blocked until connected calendars synchronize successfully and warnings are resolved."}
          </p>
          {status.mode === "SHOWCASE" && (
            <p className="text-muted-foreground">
              {status.frozenCalendars} saved calendar snapshot{status.frozenCalendars === 1 ? "" : "s"}. OTA platforms may cache calendars and do not provide real-time booking guarantees.
            </p>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {status?.feeds.some(feed => feed.lastError) && (
        <ul className="space-y-1 text-sm text-destructive">
          {status.feeds.filter(feed => feed.lastError).map(feed => (
            <li key={feed.id}>{feed.roomName} · {feed.otaName}: {feed.lastError}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        iCalendar is periodic, not transactional. Always manage urgent OTA changes on that OTA and reconcile before resuming Live.
      </p>
    </section>
  );
}
