import { Hero } from "@/components/layout/Hero";
import { AvailabilityBar } from "@/components/booking/AvailabilityBar";
import { HomeExperience } from "@/components/home/HomeExperience";
import { HousePolicies, PropertyDetails } from "@/components/home/PropertyDetails";
import { ReviewsSection } from "@/components/home/ReviewsSection";
import { getActiveRooms } from "@/lib/rooms";
import { getSiteSettings } from "@/lib/settings";
import { getPublishedReviews } from "@/lib/reviews";
import { parseDateKey } from "@/lib/utils";
import { PROPERTY, ACTIVITIES, ROOM_CATALOG } from "@/lib/constants";

export const dynamic = "force-dynamic";

const FAQS = [
  {
    q: "Is it cheaper to book directly on this website than on MakeMyTrip, Goibibo or Airbnb?",
    a: "Yes. Booking direct on sunset-homestay.vercel.app avoids the 15-20% commission OTAs charge, so Sunset Point Homestay can offer these rooms at a lower price here than on any OTA listing, with the savings passed to you.",
  },
  {
    q: "Do I have to pay the full amount upfront?",
    a: "No. The owner sets an advance-payment percentage (shown at checkout) — you can pay a partial advance online via UPI/cards and settle the balance at check-in.",
  },
  {
    q: "Can I cancel my booking, and will I get a refund?",
    a: "Yes. Go to /manage-booking with your booking ID and phone number. Cancelling before the owner's free-cancellation window gets a full refund; cancelling closer to check-in forfeits a small cancellation fee (shown before you confirm) and refunds the rest, usually automatically.",
  },
  {
    q: "Do I get to talk to the owner directly?",
    a: "Yes — every direct booking includes a WhatsApp confirmation to both you and the homestay owner, so you can message the owner directly for anything, including local tips, food, or taxi arrangements.",
  },
  {
    q: "Can I do paragliding or bungee jumping from Sunset Point Homestay?",
    a: "Yes. Bir Billing is a world-famous paragliding site. Message us on WhatsApp and we'll connect you with trusted, licensed local guides for paragliding or bungee jumping.",
  },
  {
    q: "Can I leave a review after my stay?",
    a: "Yes. After checkout, open Manage booking with your booking ID and phone number to leave a verified rating on this website. You can also review the homestay on Google — both are welcome.",
  },
];

export default async function HomePage({
  searchParams,
}: {
  searchParams: { checkIn?: string; checkOut?: string; guests?: string };
}) {
  const rooms = await getActiveRooms();
  const [settings, reviewSummary] = await Promise.all([getSiteSettings(), getPublishedReviews()]);
  const checkIn = typeof searchParams.checkIn === "string" && parseDateKey(searchParams.checkIn) ? searchParams.checkIn : undefined;
  const checkOut = typeof searchParams.checkOut === "string" && parseDateKey(searchParams.checkOut) ? searchParams.checkOut : undefined;
  const maxGuests = rooms.reduce((sum, room) => sum + room.maxGuests, 0);
  const guests = Math.min(maxGuests, Math.max(1, Math.floor(Number(searchParams.guests) || 2)));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    name: PROPERTY.name,
    description: PROPERTY.tagline,
    url: PROPERTY.siteUrl,
    telephone: PROPERTY.phone,
    priceRange: "₹1,000 - ₹1,500",
    image: PROPERTY.gallery.map((path) => `${PROPERTY.siteUrl}${path}`),
    address: {
      "@type": "PostalAddress",
      streetAddress: "Vill Kotli, near Bir Bus Stand / Billing Road",
      addressLocality: "Bir",
      addressRegion: "Himachal Pradesh",
      postalCode: "176077",
      addressCountry: "IN",
    },
    geo: {
      "@type": "GeoCoordinates",
      latitude: PROPERTY.coordinates.lat,
      longitude: PROPERTY.coordinates.lng,
    },
    amenityFeature: ROOM_CATALOG[0].amenities.map((name) => ({
      "@type": "LocationFeatureSpecification",
      name,
    })),
    makesOffer: ROOM_CATALOG.map((room) => ({
      "@type": "Offer",
      name: room.name,
      priceCurrency: "INR",
      price: room.basePrice,
      availability: "https://schema.org/InStock",
      url: `${PROPERTY.siteUrl}/rooms/${room.slug}`,
    })),
    ...(reviewSummary.count > 0 && reviewSummary.average
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: reviewSummary.average,
            reviewCount: reviewSummary.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((faq) => ({
      "@type": "Question",
      name: faq.q,
      acceptedAnswer: { "@type": "Answer", text: faq.a },
    })),
  };

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <Hero />
      <AvailabilityBar
        defaultCheckIn={checkIn}
        defaultCheckOut={checkOut}
        defaultGuests={guests}
        maxGuests={maxGuests}
      />
      <HomeExperience
        rooms={rooms}
        checkIn={checkIn}
        checkOut={checkOut}
        guests={Number.isFinite(guests) ? guests : 2}
      />
      <section className="mx-auto my-20 max-w-6xl px-4">
        <h2 className="font-serif text-3xl">Book direct and save</h2>
        <p className="mt-3 max-w-3xl text-muted-foreground">
          MakeMyTrip, Goibibo and Airbnb charge Sunset Point Homestay a 15-20% commission on every booking. Booking
          directly on this website skips that commission entirely, so these same rooms are priced lower here than on
          any OTA listing. You also get a flexible advance-payment option (pay a part now, the rest at check-in),
          direct WhatsApp contact with the owner for anything you need, and a simple self-service cancellation policy
          — no call centre, no middleman.
        </p>
        <HousePolicies policies={settings.housePolicies} />
      </section>
      <PropertyDetails settings={settings} />
      <section className="mx-auto mb-20 max-w-6xl px-4">
        <h2 className="font-serif text-3xl">Things to do nearby</h2>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          We don&apos;t run these activities ourselves, but we&apos;ll safely connect you with trusted local guides —
          just ask on WhatsApp.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {ACTIVITIES.map((activity) => (
            <div key={activity.name} className="rounded-2xl border bg-card p-5">
              <h3 className="font-medium">{activity.name}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{activity.description}</p>
            </div>
          ))}
        </div>
      </section>
      <ReviewsSection summary={reviewSummary} />
      <section className="mx-auto mb-20 max-w-4xl px-4">
        <h2 className="font-serif text-3xl">Frequently asked questions</h2>
        <div className="mt-6 space-y-4">
          {FAQS.map((faq) => (
            <div key={faq.q} className="rounded-2xl border bg-card p-5">
              <h3 className="font-medium">{faq.q}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
