import { NextResponse } from "next/server";
import { syncAllInboundFeeds } from "@/lib/ical";
import { getWebsiteMode, pausesCalendarSync } from "@/lib/operating-mode";
import { purgePastCalendarOperations } from "@/lib/calendar-operations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 60;

function authorize(request: Request) {
  if (request.headers.get("x-vercel-cron") === "1") return true;
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization");
  const url = new URL(request.url);
  const token = header?.replace("Bearer ", "") ?? url.searchParams.get("secret");
  return token === secret;
}

export async function GET(request: Request) {
  if (!authorize(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await purgePastCalendarOperations();
    const mode = await getWebsiteMode();
    if (pausesCalendarSync(mode)) {
      return NextResponse.json({ ok: true, paused: true, mode });
    }
    const results = await syncAllInboundFeeds();
    return NextResponse.json({ ok: true, syncedAt: new Date().toISOString(), results });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "iCal sync failed" },
      { status: 500 },
    );
  }
}

export const POST = GET;
