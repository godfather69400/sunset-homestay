export const PENDING_CHECKOUT_TTL_MS = 20 * 60 * 1000;

export function pendingCheckoutCutoff(now = new Date()) {
  return new Date(now.getTime() - PENDING_CHECKOUT_TTL_MS);
}

export function isPendingCheckoutActive(createdAt: Date, now = new Date()) {
  return createdAt.getTime() >= pendingCheckoutCutoff(now).getTime();
}

export function isExpiredCheckout(status: string, createdAt: Date, now = new Date()) {
  return status === "FAILED" || (status === "PENDING" && !isPendingCheckoutActive(createdAt, now));
}
