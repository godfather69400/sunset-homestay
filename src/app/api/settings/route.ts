import { NextResponse } from "next/server";
import { getSiteSettings } from "@/lib/settings";
import { getWebsiteMode } from "@/lib/operating-mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public — the guest booking form and the manage-booking page need to know
// the advance-payment percentage and cancellation policy before checkout /
// cancellation so they can show the right numbers.
export async function GET() {
  try {
    const settings = await getSiteSettings();
    const websiteMode = await getWebsiteMode();
    return NextResponse.json({ ...settings, websiteMode });
  } catch (error) {
    console.error("Could not load public website settings", error);
    return NextResponse.json({ error: "Booking status is temporarily unavailable." }, { status: 503 });
  }
}
