import assert from "node:assert/strict";
import { test } from "node:test";
import { allocateGuests, roomCombinations } from "../src/lib/room-allocation";
import { computeCancellationRefund } from "../src/lib/pricing";
import { parseDateKey } from "../src/lib/utils";
import { createOrderSchema } from "../src/lib/validations";
import { summarizeReservation, type ReservationRoom } from "../src/lib/reservation";

const options = [
  { roomId: "double", name: "Double", maxGuests: 2, totalAmount: 2400, available: true },
  { roomId: "triple", name: "Triple", maxGuests: 3, totalAmount: 3000, available: true },
  { roomId: "blocked", name: "Blocked", maxGuests: 3, totalAmount: 1000, available: false },
];

test("groups receive combinations of rooms that can accommodate everyone", () => {
  const result = roomCombinations(options, 5);
  assert.equal(result.length, 1);
  assert.equal(result[0].totalAmount, 5400);
  assert.deepEqual(result[0].rooms, [{ roomId: "double", guests: 2 }, { roomId: "triple", guests: 3 }]);
  assert.equal(roomCombinations(options, 6).length, 0);
  assert.deepEqual(roomCombinations(options, 2)[0].rooms, [{ roomId: "double", guests: 2 }]);
  assert.equal(allocateGuests(options.slice(0, 2), 1), null);
});

test("existing single room checkout and larger group checkout validate", () => {
  const common = { checkIn: "2027-03-01", checkOut: "2027-03-03", guestName: "Test guest", guestPhone: "9999999999", guestEmail: "" };
  assert.ok(createOrderSchema.safeParse({ ...common, roomId: "double", guests: 2 }).success);
  assert.ok(createOrderSchema.safeParse({ ...common, roomIds: ["double", "triple"], guests: 5 }).success);
  assert.ok(!createOrderSchema.safeParse({ ...common, guests: 5 }).success);
});

test("a multi-room payment and partial refund use totals for the whole reservation", () => {
  const group = "SPH-GROUP";
  const rows = [
    { id: "second", bookingNumber: "SPH-SECOND", groupRef: group, guestCount: 3, totalAmount: 3000, depositAmount: 1500, balanceDue: 1500, paymentStatus: "PAID", room: { name: "Triple" } },
    { id: "lead", bookingNumber: group, groupRef: group, guestCount: 2, totalAmount: 2400, depositAmount: 1200, balanceDue: 1200, paymentStatus: "PAID", razorpayPaymentId: "payment", room: { name: "Double" } },
  ] as ReservationRoom[];
  const summary = summarizeReservation(rows);
  assert.equal(summary.id, "lead");
  assert.equal(summary.bookingNumber, group);
  assert.equal(summary.guestCount, 5);
  assert.equal(summary.totalAmount, 5400);
  assert.equal(summary.depositAmount, 2700);
  assert.equal(summary.balanceDue, 2700);
  const preview = computeCancellationRefund(summary.depositAmount, parseDateKey("2027-03-04")!, { freeCancellationDays: 3, cancellationFeePercent: 25 }, new Date("2027-03-01T19:00:00Z"));
  assert.equal(preview.daysUntilCheckIn, 2);
  assert.equal(preview.refundAmount, 2025);
});
