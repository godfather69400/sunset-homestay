import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { pendingCheckoutCutoff } from "./checkout-holds";

// Serialize inventory changes for the same room, including simultaneous checkout and admin requests.
export function withRoomLock<T>(roomId: string, action: (tx: Prisma.TransactionClient) => Promise<T>) {
  return withRoomLocks([roomId], action);
}

export function withRoomLocks<T>(roomIds: string[], action: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async (tx) => {
    for (const id of Array.from(new Set(roomIds)).sort()) {
      await tx.$queryRaw`SELECT id FROM "Room" WHERE id = ${id} FOR UPDATE`;
    }
    return action(tx);
  }, { maxWait: 10000, timeout: 20000 });
}

export function findRoomConflict(tx: Prisma.TransactionClient, roomId: string, checkIn: Date, checkOut: Date, ignoreId?: string) {
  return tx.booking.findFirst({
    where: {
      roomId,
      blocksInventory: true,
      id: ignoreId ? { not: ignoreId } : undefined,
      checkIn: { lt: checkOut },
      checkOut: { gt: checkIn },
      OR: [
        { paymentStatus: "PAID" },
        { paymentStatus: "PENDING", createdAt: { gte: pendingCheckoutCutoff() } },
      ],
    },
    select: { id: true, bookingNumber: true, source: true },
  });
}
