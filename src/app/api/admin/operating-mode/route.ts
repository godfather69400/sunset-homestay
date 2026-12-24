import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminSession } from "@/lib/auth";
import { buildOutboundCalendar, syncAllInboundFeeds } from "@/lib/ical";
import { CalendarExportChannel } from "@prisma/client";
import { feedsReady } from "@/lib/calendar-health";
import { pendingCheckoutCutoff } from "@/lib/checkout-holds";
import {
  acquireOperatingModeLock,
  getWebsiteMode,
  saveWebsiteMode,
  WEBSITE_MODES,
} from "@/lib/operating-mode";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const requestSchema = z.object({ mode: z.enum(WEBSITE_MODES) });
export async function GET() {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const [mode, feeds, pendingCheckouts, snapshots] = await Promise.all([
      getWebsiteMode(),
      prisma.icalFeed.findMany({
        where: { room: { isActive: true } },
        include: { room: { select: { name: true } } },
      }),
      prisma.booking.count({
        where: {
          source: "DIRECT",
          paymentStatus: "PENDING",
          createdAt: { gte: pendingCheckoutCutoff() },
        },
      }),
      prisma.icalSnapshot.count(),
    ]);
    return NextResponse.json({
      mode,
      feedsReady: feedsReady(feeds),
      feeds: feeds.map(({ id, otaName, lastSyncedAt, lastError, room }) => ({
        id, otaName, roomName: room.name, lastSyncedAt, lastError,
      })),
      pendingCheckouts,
      frozenCalendars: snapshots,
    });
  } catch (error) {
    console.error("Could not load website operating mode", error);
    return NextResponse.json({ error: "Could not load website operating mode." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Choose Live, Enquiry only, or Showcase." }, { status: 400 });
  }

  try {
    const targetMode = parsed.data.mode;
    const currentMode = await getWebsiteMode();
    if (targetMode === currentMode) return NextResponse.json({ mode: currentMode, unchanged: true });

    if (targetMode === "LIVE") {
      const syncResults = await syncAllInboundFeeds({ allowShowcase: true });
      const feeds = await prisma.icalFeed.findMany({
        where: { room: { isActive: true } },
      });
      if (!feedsReady(feeds)) {
        return NextResponse.json({
          error: "Live bookings remain paused: synchronize every connected calendar and resolve its warnings first.",
          mode: currentMode,
          syncResults,
          feedsReady: false,
        }, { status: 409 });
      }
      const changed = await prisma.$transaction(async tx => {
        await acquireOperatingModeLock(tx);
        if (await getWebsiteMode(tx) !== currentMode) return false;
        await saveWebsiteMode(tx, "LIVE");
        return true;
      });
      if (!changed) {
        return NextResponse.json({ error: "The operating mode changed. Refresh and try again.", mode: await getWebsiteMode() }, { status: 409 });
      }
      return NextResponse.json({ mode: "LIVE", syncResults });
    }

    if (targetMode === "SHOWCASE") {
      const result = await prisma.$transaction(async tx => {
        await acquireOperatingModeLock(tx);
        if (await getWebsiteMode(tx) !== currentMode) return { changed: false as const };

        await tx.booking.updateMany({
          where: {
            source: "DIRECT",
            paymentStatus: "PENDING",
            createdAt: { lt: pendingCheckoutCutoff() },
          },
          data: { paymentStatus: "FAILED" },
        });
        const pendingCheckouts = await tx.booking.count({
          where: {
            source: "DIRECT",
            paymentStatus: "PENDING",
            createdAt: { gte: pendingCheckoutCutoff() },
          },
        });
        if (pendingCheckouts) return { changed: true as const, pendingCheckouts };

        const rooms = await tx.room.findMany({
          include: {
            bookings: {
              where: {
                paymentStatus: "PAID",
                blocksInventory: true,
                checkOut: { gt: new Date() },
              },
              orderBy: { checkIn: "asc" },
              select: {
                id: true,
                bookingNumber: true,
                checkIn: true,
                checkOut: true,
                source: true,
                paymentStatus: true,
                blocksInventory: true,
              },
            },
          },
        });
        const channels: CalendarExportChannel[] = ["ALL", "MMT", "AIRBNB", "BOOKING_COM"];
        for (const room of rooms) {
          for (const channel of channels) {
            const content = buildOutboundCalendar(room.name, room.id, room.bookings, channel).toString();
            await tx.icalSnapshot.upsert({
              where: { roomId_channel: { roomId: room.id, channel } },
              update: { content },
              create: { roomId: room.id, channel, content },
            });
          }
        }
        await saveWebsiteMode(tx, "SHOWCASE");
        return { changed: true as const, pendingCheckouts: 0 };
      });
      if (!result.changed) {
        return NextResponse.json({ error: "The operating mode changed. Refresh and try again.", mode: await getWebsiteMode() }, { status: 409 });
      }
      if (result.pendingCheckouts) {
        return NextResponse.json({
          error: "Wait for active checkouts to finish before pausing calendar sync. Switch to Enquiry only first to stop new checkouts.",
          pendingCheckouts: result.pendingCheckouts,
          mode: currentMode,
        }, { status: 409 });
      }
      return NextResponse.json({ mode: "SHOWCASE", frozenCalendars: true });
    }

    const changed = await prisma.$transaction(async tx => {
      await acquireOperatingModeLock(tx);
      if (await getWebsiteMode(tx) !== currentMode) return false;
      await saveWebsiteMode(tx, "ENQUIRY_ONLY");
      return true;
    });
    if (!changed) {
      return NextResponse.json({ error: "The operating mode changed. Refresh and try again.", mode: await getWebsiteMode() }, { status: 409 });
    }

    const syncResults = currentMode === "SHOWCASE"
      ? await syncAllInboundFeeds({ allowShowcase: true })
      : [];
    return NextResponse.json({ mode: "ENQUIRY_ONLY", syncResults });
  } catch (error) {
    console.error("Could not update website operating mode", error);
    return NextResponse.json({ error: "Could not update website operating mode." }, { status: 503 });
  }
}
