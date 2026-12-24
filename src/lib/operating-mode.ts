import { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "./prisma";

export const WEBSITE_MODES = ["LIVE", "ENQUIRY_ONLY", "SHOWCASE"] as const;
export type WebsiteOperatingMode = (typeof WEBSITE_MODES)[number];

const SETTINGS_ID = "singleton";

export function acceptsOnlineBookings(mode: WebsiteOperatingMode) {
  return mode === "LIVE";
}

export function allowsAvailabilitySearch(mode: WebsiteOperatingMode) {
  return mode !== "SHOWCASE";
}

export function pausesCalendarSync(mode: WebsiteOperatingMode) {
  return mode === "SHOWCASE";
}

export async function acquireOperatingModeLock(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(51621, 904) IS NOT NULL AS acquired`;
}

export async function getWebsiteMode(
  client: Prisma.TransactionClient | PrismaClient = prisma,
): Promise<WebsiteOperatingMode> {
  const setting = await client.siteSetting.findUnique({
    where: { id: SETTINGS_ID },
    select: { websiteMode: true },
  });
  return setting?.websiteMode ?? "LIVE";
}

export async function saveWebsiteMode(
  tx: Prisma.TransactionClient,
  websiteMode: WebsiteOperatingMode,
) {
  await tx.siteSetting.upsert({
    where: { id: SETTINGS_ID },
    update: { websiteMode },
    create: { id: SETTINGS_ID, websiteMode },
  });
}

export function modeNotice(mode: WebsiteOperatingMode) {
  if (mode === "ENQUIRY_ONLY") {
    return "Online booking is paused. Please contact the owner to confirm your stay.";
  }
  if (mode === "SHOWCASE") {
    return "Online booking and calendar synchronization are paused. Please contact the owner.";
  }
  return "";
}
