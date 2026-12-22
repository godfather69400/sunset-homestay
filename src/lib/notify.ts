import { prisma } from "./prisma";
import { sendBookingConfirmationEmail, sendCancellationEmail } from "./email";
import { sendBookingConfirmation } from "./whatsapp";

type BookingNotifyInput = {
  id: string;
  guestName: string;
  guestPhone: string;
  guestEmail?: string | null;
  bookingNumber: string;
  checkIn: Date | string;
  checkOut: Date | string;
  roomName: string;
  totalAmount?: number;
  depositAmount?: number;
  balanceDue?: number;
};

export async function notifyPaidBooking(booking: BookingNotifyInput) {
  const payload = {
    guestName: booking.guestName,
    guestPhone: booking.guestPhone,
    guestEmail: booking.guestEmail,
    bookingNumber: booking.bookingNumber,
    checkIn: booking.checkIn,
    checkOut: booking.checkOut,
    roomName: booking.roomName,
    totalAmount: booking.totalAmount,
    depositAmount: booking.depositAmount,
    balanceDue: booking.balanceDue,
  };

  const whatsapp = await sendBookingConfirmation(payload);
  const email = await sendBookingConfirmationEmail(payload);

  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      whatsappSentAt: whatsapp.sent ? new Date() : null,
      whatsappError: whatsapp.error ?? null,
      emailSentAt: email.sent ? new Date() : null,
      emailError: email.skipped ? null : (email.error ?? null),
    },
  });

  return { whatsapp, email };
}

export async function notifyCancelledBooking(
  input: Parameters<typeof sendCancellationEmail>[0],
) {
  const email = await sendCancellationEmail(input);
  return { email };
}
