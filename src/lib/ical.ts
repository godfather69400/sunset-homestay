import ical, { ICalCalendar } from "ical-generator";
import icalParser from "node-ical";
import { BookingSource, OtaName } from "@prisma/client";
import { prisma } from "./prisma";
import { PROPERTY } from "./constants";
import { addDays, startOfDay, toDateKey, todayKeyIst, parseDateKey } from "./utils";
import { findRoomConflict, withRoomLock } from "./inventory";
import { createHash } from "crypto";
import { notifyFailure } from "./alerts";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://sunsetpointbir.com";

export function otaToSource(otaName: OtaName): BookingSource {
  switch (otaName) {
    case "AIRBNB":
      return "ICAL_AIRBNB";
    case "BOOKING_COM":
      return "ICAL_BOOKING";
    case "MMT":
    default:
      return "ICAL_MMT";
  }
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/**
 * iCal timestamps are messy: DATE-only all-day values, floating local times,
 * TZID zones, and invalid DTEND/DTSTART pairs. Normalize to calendar dates
 * in the property timezone context (date-only, check-out exclusive).
 */
export function parseIcalDate(value: unknown): Date | null {
  if (!value) return null;

  if (isValidDate(value)) {
    if ((value as Date & { dateOnly?: boolean }).dateOnly) return startOfDay(value);
    const key = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(value);
    return parseDateKey(key);
  }

  if (typeof value === "string") {
    const compact = value.trim();
    const dateOnly = compact.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (dateOnly) {
      return parseDateKey(`${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`);
    }

    const dashed = compact.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (dashed) {
      return parseDateKey(`${dashed[1]}-${dashed[2]}-${dashed[3]}`);
    }

    const fallback = new Date(compact);
    return Number.isNaN(fallback.getTime()) ? null : startOfDay(fallback);
  }

  if (typeof value === "object" && value && "toJSDate" in value) {
    try {
      const jsDate = (value as { toJSDate: () => Date }).toJSDate();
      return isValidDate(jsDate) ? startOfDay(jsDate) : null;
    } catch {
      return null;
    }
  }

  return null;
}

export function normalizeStayWindow(start: Date, end: Date | null) {
  const checkIn = startOfDay(start);
  let checkOut = end ? startOfDay(end) : addDays(checkIn, 1);

  if (checkOut.getTime() === checkIn.getTime()) {
    checkOut = addDays(checkIn, 1);
  }

  if (checkOut < checkIn) {
    throw new Error(
      `Invalid iCal window: DTEND ${toDateKey(checkOut)} is before DTSTART ${toDateKey(checkIn)}`,
    );
  }

  return { checkIn, checkOut };
}

export function buildOutboundCalendar(
  roomName: string,
  roomId: string,
  bookings: { id: string; bookingNumber: string; checkIn: Date; checkOut: Date; source: string; paymentStatus?: string; blocksInventory?: boolean }[],
): ICalCalendar {
  const calendar = ical({
    name: `${PROPERTY.name} — ${roomName}`,
    prodId: { company: "Sunset Point Homestay", product: "Direct Booking Calendar" },
    timezone: "Asia/Kolkata",
    url: `${SITE_URL}/api/ical/${roomId}.ics`,
    ttl: 60 * 15,
  });

  for (const booking of bookings) {
    // Manual publication requires explicit consent, which is not yet modeled.
    if (booking.source !== "DIRECT" || booking.paymentStatus !== "PAID" || booking.blocksInventory !== true) continue;
    try {
      const { checkIn, checkOut } = normalizeStayWindow(booking.checkIn, booking.checkOut);
      calendar.createEvent({
        id: booking.bookingNumber,
        start: checkIn,
        end: checkOut,
        allDay: true,
        summary: "Reserved — Sunset Point Homestay",
        description: `Direct booking calendar block (${booking.source}). Booking ${booking.bookingNumber}.`,
        location: PROPERTY.address,
        url: SITE_URL,
      });
    } catch (error) {
      console.error("Skipping outbound event with bad timestamps", booking.id, error);
    }
  }

  return calendar;
}

function normalizeFeedUrl(importUrl: string) {
  return importUrl.trim().replace(/^webcal:/i, "https:");
}

export async function fetchAndParseFeed(importUrl: string) {
  const url = normalizeFeedUrl(importUrl);
  if (new URL(url).pathname.startsWith("/api/ical/")) throw new Error("Import the OTA export URL, not the website calendar.");
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "follow",
    headers: { Accept: "text/calendar, text/plain, */*" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
  const body = (await response.text()).trim();
  if (!/^BEGIN:VCALENDAR\r?\n/i.test(body) || !/\r?\nEND:VCALENDAR$/i.test(body) || !/^VERSION:2\.0\s*$/im.test(body)) {
    throw new Error("Remote payload is not a complete iCalendar document.");
  }
  const parsed = await icalParser.async.parseICS(body);
  const declared = body.match(/^BEGIN:VEVENT\s*$/gim)?.length ?? 0;
  const parsedCount = Object.values(parsed).filter((entry) => entry.type === "VEVENT").length;
  if (declared !== parsedCount) throw new Error("Calendar has malformed or duplicate events.");
  return { parsed, cancellationOnly: /^METHOD(?:;[^:]+)?:CANCEL\s*$/im.test(body) };
}

type ParsedVEvent = {
  type?: string;
  uid?: string;
  summary?: string;
  start?: unknown;
  end?: unknown;
  status?: string;
  description?: string;
  rrule?: unknown;
  recurrences?: unknown;
};

function asVEvent(entry: unknown): ParsedVEvent | null {
  if (!entry || typeof entry !== "object") return null;
  const event = entry as ParsedVEvent;
  if (event.type !== "VEVENT") return null;
  return event;
}

export async function syncInboundFeed(feedId: string) {
  const feed = await prisma.icalFeed.findUnique({
    where: { id: feedId },
    include: { room: true },
  });

  if (!feed) {
    throw new Error(`iCal feed ${feedId} not found.`);
  }

  const source = otaToSource(feed.otaName);
  const { parsed, cancellationOnly } = await fetchAndParseFeed(feed.importUrl);

  const events = new Map<string, { checkIn: Date; checkOut: Date; summary: string }>();
  const cancelled = new Set<string>();
  const errors: string[] = [];
  for (const raw of Object.values(parsed)) {
    const event = asVEvent(raw);
    if (!event) continue;
    const uid = event.uid?.toString().trim();
    if (!uid) throw new Error("Calendar event is missing its UID.");
    if (cancellationOnly || event.status?.toUpperCase() === "CANCELLED") {
      cancelled.add(uid);
      continue;
    }
    // Our own exports can be reflected by other channels. Never turn those
    // copies into independent reservations that survive the original cancellation.
    if (/^(?:SPH|BLK|INV|MMT|BOO|AIR)-\d{8}-[A-Z0-9]{4}(?:@|$)/i.test(uid) ||
        /^OTA-[a-f0-9]{32}(?:@|$)/i.test(uid) ||
        event.description?.includes("Direct booking calendar block (")) continue;
    if (event.rrule || event.recurrences) throw new Error(`Unsupported recurring reservation: ${uid}`);
    const start = parseIcalDate(event.start);
    const end = parseIcalDate(event.end);
    if (!start || (event.end && !end)) throw new Error(`Invalid dates for UID ${uid}`);
    events.set(uid, {
      ...normalizeStayWindow(start, end),
      summary: event.summary?.toString() || `${feed.otaName} reservation`,
    });
  }
  const today = parseDateKey(todayKeyIst())!;
  const result = await withRoomLock(feed.roomId, async (tx) => {
    const currentFeed = await tx.icalFeed.findUnique({ where: { id: feed.id } });
    if (!currentFeed || currentFeed.updatedAt.getTime() !== feed.updatedAt.getTime()) {
      throw new Error("Calendar changed during sync. Please pull again.");
    }
    const existing = await tx.booking.findMany({ where: { roomId: feed.roomId, source } });
    const exported = await tx.booking.findMany({ where: { roomId: feed.roomId }, select: { bookingNumber: true } });
    const exportedIds = new Set(exported.map((booking) => booking.bookingNumber));
    for (const uid of Array.from(events.keys())) if (exportedIds.has(uid)) events.delete(uid);
    let released = 0;
    let imported = 0;
    const conflicts: string[] = [];
    const newConflicts: string[] = [];
    const uidKey = (uid: string) => `${source}:${uid}`;
    // Legacy rows used the raw UID. Scope reconciliation to this room/channel.
    for (const booking of existing) {
      const rawUid = booking.icalUid?.startsWith(`${source}:`)
        ? booking.icalUid.slice(source.length + 1) : booking.icalUid;
      if (!rawUid || booking.paymentStatus === "CANCELLED") continue;
      if (!cancellationOnly && !events.has(rawUid) && !cancelled.has(rawUid) && booking.checkOut > today) {
        errors.push(`Retained missing event for owner review: ${booking.bookingNumber}`);
      }
      if (cancelled.has(rawUid)) {
        await tx.booking.update({ where: { id: booking.id }, data: {
          paymentStatus: "CANCELLED", cancelledAt: new Date(), cancelledBy: "OTA",
        } });
        released++;
      }
    }
    for (const [uid, event] of Array.from(events.entries())) {
      if (cancelled.has(uid)) continue;
      const prior = existing.find((booking) => booking.icalUid === uid || booking.icalUid === uidKey(uid));
      const conflict = await findRoomConflict(tx, feed.roomId, event.checkIn, event.checkOut, prior?.id);
      if (conflict) {
        const message = `${feed.room.name}: ${uid} overlaps ${conflict.bookingNumber} (${toDateKey(event.checkIn)} to ${toDateKey(event.checkOut)})`;
        conflicts.push(message);
        if (!currentFeed.lastError?.includes(message)) newConflicts.push(message);
      }
      const data = {
        checkIn: event.checkIn, checkOut: event.checkOut, paymentStatus: "PAID" as const,
        cancelledAt: null, cancelledBy: null, notes: prior?.invoiceIssuedAt ? prior.notes : event.summary,
      };
      if (prior) {
        await tx.booking.update({ where: { id: prior.id }, data });
      } else {
        const hash = createHash("sha256").update(JSON.stringify([feed.roomId, source, uid])).digest("hex").slice(0, 32);
        await tx.booking.create({ data: {
          ...data, bookingNumber: `OTA-${hash}`, roomId: feed.roomId, source,
          icalUid: uidKey(uid), guestName: `${feed.otaName} guest`,
          guestPhone: "OTA", guestEmail: "ota@sunsetpoint.local", totalAmount: 0,
        } });
      }
      imported++;
    }
    errors.push(...conflicts);
    await tx.icalFeed.update({ where: { id: feed.id }, data: {
      lastSyncedAt: new Date(), lastError: errors.length ? errors.slice(0, 8).join(" | ") : null,
    } });
    return { imported, released, newConflicts };
  });
  if (result.newConflicts.length) {
    notifyFailure(`Double-booking risk on ${feed.room.name}`, result.newConflicts.join("\n")).catch(() => {});
  }
  return { feedId: feed.id, room: feed.room.name, otaName: feed.otaName,
    imported: result.imported, released: result.released, skipped: 0, errors };
}

const runningSyncs = new Map<string, Promise<Awaited<ReturnType<typeof syncInboundFeed>>>>();

function pullFeed(feedId: string) {
  const running = runningSyncs.get(feedId);
  if (running) return running;
  const pull = syncInboundFeed(feedId).finally(() => runningSyncs.delete(feedId));
  runningSyncs.set(feedId, pull);
  return pull;
}

export async function syncAllInboundFeeds(options: { roomId?: string; staleOnly?: boolean } = {}) {
  const feeds = await prisma.icalFeed.findMany({
    where: {
      roomId: options.roomId,
      ...(options.staleOnly ? { OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: new Date(Date.now() - 15 * 60 * 1000) } }] } : {}),
    },
    include: { room: true },
  });
  return Promise.all(
    feeds.map(async (feed) => {
      try {
        return { ok: true as const, ...(await pullFeed(feed.id)) };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown iCal sync error";
        const updated = await prisma.icalFeed.updateMany({
          where: { id: feed.id, updatedAt: feed.updatedAt },
          data: { lastError: message },
        });
        if (updated.count) {
          notifyFailure(`OTA calendar sync failed (${feed.otaName} ? ${feed.room.name})`, message).catch(() => {});
        }
        return { ok: false as const, feedId: feed.id, error: message };
      }
    }),
  );
}

// Hosting permits one scheduled run per day. Refresh stale feeds during normal
// calendar use as well, bounded by the fetch timeout and a 15-minute interval.
export async function refreshStaleCalendars(roomId?: string) {
  await syncAllInboundFeeds({ roomId, staleOnly: true });
}
