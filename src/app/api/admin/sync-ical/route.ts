import { NextResponse } from "next/server";
import { isAdminSession } from "@/lib/auth";
import { syncAllInboundFeeds } from "@/lib/ical";
import { getWebsiteMode, pausesCalendarSync } from "@/lib/operating-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST() {
  if (!(await isAdminSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const mode = await getWebsiteMode();
  if (pausesCalendarSync(mode)) {
    return NextResponse.json({
      error: "Calendar synchronization is paused in Showcase mode.",
      mode,
    }, { status: 409 });
  }

  try {
    const results = await syncAllInboundFeeds();
    return NextResponse.json({ ok: true, results });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "iCal sync failed" },
      { status: 500 },
    );
  }
}
