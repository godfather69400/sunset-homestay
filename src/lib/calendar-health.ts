export const MAX_FEED_AGE_MS = 15 * 60 * 1000;

export type FeedHealth = { lastSyncedAt: Date | null; lastError: string | null };

export function feedsReady(feeds: FeedHealth[], now = new Date()): boolean {
  return feeds.every(feed => {
    const age = feed.lastSyncedAt ? now.getTime() - feed.lastSyncedAt.getTime() : Infinity;
    return !feed.lastError && age >= 0 && age < MAX_FEED_AGE_MS;
  });
}

export const CALENDAR_UNAVAILABLE = "Online availability is temporarily being verified. Please contact us on WhatsApp to confirm your stay.";
