import { notFound } from "next/navigation";
import { isAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PROPERTY } from "@/lib/constants";
import { formatDisplayDate, formatInr, nightsBetween } from "@/lib/utils";
import { PrintInvoice } from "./PrintInvoice";

export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: { params: { id: string } }) {
  if (!(await isAdminSession())) notFound();
  const booking = await prisma.booking.findUnique({ where: { id: params.id }, include: { room: true } });
  if (!booking?.invoiceIssuedAt) notFound();
  const paid = booking.depositAmount || (booking.source === "DIRECT" && !booking.balanceDue ? booking.totalAmount : 0);
  return (
    <main className="invoice-sheet mx-auto max-w-3xl space-y-8 bg-white p-8 text-stone-900 print:p-0">
      <div className="flex justify-end print:hidden"><PrintInvoice /></div>
      <header className="flex flex-wrap justify-between gap-6 border-b pb-6">
        <div><h1 className="font-serif text-3xl">{PROPERTY.name}</h1><p className="mt-2 max-w-sm text-sm">{PROPERTY.address}</p><p>{PROPERTY.phone}</p></div>
        <div><h2 className="text-2xl font-semibold">Invoice</h2><p>{booking.bookingNumber}</p><p>Issued {formatDisplayDate(booking.invoiceIssuedAt)}</p></div>
      </header>
      <section className="grid gap-5 sm:grid-cols-2">
        <div><h3 className="font-semibold">Billed to</h3><p>{booking.guestName}</p><p>{booking.guestPhone}</p><p>{booking.guestEmail}</p></div>
        <div><h3 className="font-semibold">Stay details</h3><p>{booking.room.name}</p><p>Check-in {formatDisplayDate(booking.checkIn)}</p><p>Check-out {formatDisplayDate(booking.checkOut)}</p><p>{nightsBetween(booking.checkIn, booking.checkOut)} nights · {booking.guestCount} guests</p></div>
      </section>
      <table className="w-full border-collapse text-left">
        <thead><tr className="border-b"><th className="py-3">Description</th><th className="text-right">Amount</th></tr></thead>
        <tbody><tr className="border-b"><td className="py-4">Accommodation</td><td className="text-right">{formatInr(booking.totalAmount)}</td></tr></tbody>
        <tfoot>
          <tr><th className="pt-4">Total</th><td className="pt-4 text-right font-semibold">{formatInr(booking.totalAmount)}</td></tr>
          <tr><td className="py-2">Amount received</td><td className="text-right">{formatInr(paid)}</td></tr>
          <tr><th className="border-t py-3">Balance due</th><td className="border-t text-right font-semibold">{formatInr(booking.balanceDue)}</td></tr>
        </tfoot>
      </table>
      {!booking.blocksInventory && booking.paymentStatus !== "CANCELLED" && <p className="text-sm text-muted-foreground">Invoice only. Room reservation pending.</p>}
      {booking.paymentStatus === "CANCELLED" && <p className="font-semibold text-red-700">{booking.blocksInventory ? "Reservation cancelled" : "Invoice voided"}</p>}
      <p className="border-t pt-4 text-sm">Thank you for staying at {PROPERTY.name}.</p>
    </main>
  );
}
