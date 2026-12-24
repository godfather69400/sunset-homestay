import { z } from "zod";

export const availabilityQuerySchema = z.object({
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.coerce.number().int().min(1).max(32).default(2),
  roomId: z.string().optional(),
});

export const createOrderSchema = z.object({
  roomId: z.string().min(1).optional(),
  roomIds: z.array(z.string().min(1)).min(1).max(16).optional(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guests: z.coerce.number().int().min(1).max(32),
  guestName: z.string().min(2).max(80),
  guestPhone: z.string().min(10).max(20),
  guestEmail: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((value) => (value ?? "").toLowerCase())
    .refine((value) => value === "" || z.string().email().safeParse(value).success, {
      message: "Enter a valid email",
    }),
}).refine(data => Boolean(data.roomId || data.roomIds?.length), { message: "Choose rooms for your stay." });

export const adminLoginSchema = z.object({
  password: z.string().min(1),
});

export const blockDateSchema = z.object({
  roomId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  blocked: z.boolean(),
  note: z.string().max(160).optional(),
});

export const priceOverrideSchema = z.object({
  roomId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  customPrice: z.coerce.number().int().min(500).max(50000),
  note: z.string().max(160).optional(),
});

export const icalFeedSchema = z.object({
  roomId: z.string().min(1),
  otaName: z.enum(["MMT", "BOOKING_COM", "AIRBNB"]),
  importUrl: z
    .string()
    .trim()
    .transform((value) => value.replace(/^webcal:/i, "https:"))
    .pipe(z.string().url()),
});

export const roomRateSchema = z.object({
  roomId: z.string().min(1),
  basePrice: z.coerce.number().int().min(500).max(50000),
});

export const priceRangeSchema = z.object({
  roomId: z.string().min(1),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  customPrice: z.coerce.number().int().min(500).max(50000),
  note: z.string().max(160).optional(),
});

export const bookingUpdateSchema = z.object({
  id: z.string().min(1),
  issueInvoice: z.boolean().optional(),
  blockInvoiceCalendar: z.boolean().optional(),
  replaceManualBlocks: z.boolean().optional(),
  manualRefundAmount: z.coerce.number().int().min(0).max(2000000).optional(),
  paymentStatus: z.enum(["PENDING", "PAID", "FAILED", "CANCELLED"]).optional(),
  notes: z.string().max(400).optional(),
  razorpayPaymentId: z.string().max(80).optional(),
  totalAmount: z.coerce.number().int().min(0).max(2000000).optional(),
  depositAmount: z.coerce.number().int().min(0).max(2000000).optional(),
  guestName: z.string().min(2).max(80).optional(),
  guestPhone: z.string().min(5).max(20).optional(),
});

export const siteSettingsSchema = z.object({
  depositPercent: z.coerce.number().int().min(1).max(100).optional(),
  freeCancellationDays: z.coerce.number().int().min(0).max(30).optional(),
  cancellationFeePercent: z.coerce.number().int().min(0).max(100).optional(),
  housePolicies: z.array(z.string().trim().min(1).max(240)).max(20).optional(),
  aboutProperty: z.string().max(2000).optional(),
  howToReach: z.string().max(2000).optional(),
  nearbyPlaces: z.array(z.string().trim().min(1).max(240)).max(20).optional(),
});

export const roomDetailsSchema = z.object({
  roomId: z.string().min(1),
  name: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().min(10).max(800).optional(),
  bedType: z.string().trim().min(2).max(80).optional(),
  maxGuests: z.coerce.number().int().min(1).max(8).optional(),
  viewType: z.string().trim().min(2).max(120).optional(),
  amenities: z.array(z.string().trim().min(1).max(80)).min(1).max(30).optional(),
});

export const reviewCreateSchema = z.object({
  bookingNumber: z.string().trim().min(4).max(40),
  guestPhone: z.string().trim().min(5).max(20),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(4).max(600),
});

export const reviewModerationSchema = z.object({
  id: z.string().min(1),
  published: z.boolean(),
});

// Guests can look up their stay with either their booking ID or the phone
// number they booked with — whichever they have handy. If they give both,
// both must point at the same booking (extra safety); if they give one,
// that one alone is enough to find it.
export const bookingLookupSchema = z
  .object({
    bookingNumber: z.string().trim().max(40).optional().or(z.literal("")),
    guestPhone: z.string().trim().max(20).optional().or(z.literal("")),
  })
  .transform(({ bookingNumber, guestPhone }) => ({
    bookingNumber: bookingNumber?.trim() || undefined,
    guestPhone: guestPhone?.trim() || undefined,
  }))
  .refine((data) => Boolean(data.bookingNumber) && Boolean(data.guestPhone), {
    message: "Enter both your booking ID and the phone number you booked with.",
  });

// Cancelling is destructive, so it always requires the exact booking ID that
// a successful lookup already resolved — never just a phone number alone.
export const bookingCancelSchema = z.object({
  releaseOnly: z.boolean().optional(),
  bookingNumber: z.string().trim().min(4).max(40),
  guestPhone: z.string().trim().min(5).max(20),
});

export const adminInvoiceSchema = z.object({
  roomId: z.string().min(1),
  guestName: z.string().trim().min(2).max(80),
  guestPhone: z.string().trim().max(20),
  guestEmail: z.union([z.string().trim().email(), z.literal("")]),
  guestCount: z.coerce.number().int().min(1).max(8),
  checkIn: z.string(),
  checkOut: z.string(),
  totalAmount: z.coerce.number().int().min(0).max(2000000),
  depositAmount: z.coerce.number().int().min(0).max(2000000),
  notes: z.string().trim().max(400).optional(),
  existingReservation: z.boolean().default(false),
  replaceManualBlocks: z.boolean().default(false),
}).refine((data) => data.depositAmount <= data.totalAmount, { message: "Paid amount cannot exceed invoice total." });
