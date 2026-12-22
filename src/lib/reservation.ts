import { Booking, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export type ReservationRoom = Booking & { room: { name: string } };

export function reservationWhere(booking: Booking): Prisma.BookingWhereInput {
  return booking.groupRef ? { groupRef: booking.groupRef } : { id: booking.id };
}

export async function reservationRooms(booking: Booking) {
  return prisma.booking.findMany({ where: reservationWhere(booking), include: { room: { select: { name: true } } } });
}

export function summarizeReservation(rows: ReservationRoom[]) {
  const lead = rows.find(row => row.bookingNumber === row.groupRef) ?? rows[0];
  const totalAmount = rows.reduce((sum, row) => sum + row.totalAmount, 0);
  const depositAmount = rows.reduce((sum, row) => sum + (row.depositAmount || ((row.paymentStatus === "PAID" || Boolean(row.razorpayPaymentId)) && !row.balanceDue ? row.totalAmount : 0)), 0);
  return {
    ...lead,
    bookingNumber: lead.groupRef ?? lead.bookingNumber,
    roomName: rows.map(row => row.room.name).join(" + "),
    rooms: rows.map(row => ({ name: row.room.name, guests: row.guestCount, bookingNumber: row.bookingNumber })),
    guestCount: rows.reduce((sum, row) => sum + row.guestCount, 0),
    totalAmount,
    depositAmount,
    balanceDue: rows.reduce((sum, row) => sum + row.balanceDue, 0),
    refundAmount: rows.reduce((sum, row) => sum + (row.refundAmount ?? 0), 0),
  };
}
