export const PROPERTY = {
  name: "Sunset Point Homestay",
  shortName: "Sunset Point",
  location: "Bir, Himachal Pradesh",
  area: "Vill Kotli, near Bir Bus Stand / Billing Road",
  address:
    "Sunset Point Home Stay And Food Corner, Vill Kotli, P.O. Bir, Teh. Baijnath, Distt. Kangra, Himachal Pradesh 176077",
  tagline: "Serene Himalayan Living & Sunset Views in Bir Billing",
  checkIn: "12:00 PM",
  checkOut: "10:00 AM",
  phone: "+91 98170 63210",
  phoneDigits: "919817063210",
  siteUrl: "https://sunset-homestay.vercel.app",
  mapsUrl:
    "https://www.google.com/maps/search/?api=1&query=Sunset+Point+Home+Stay+And+Food+Corner+Vill+Kotli+Bir+Himachal+Pradesh",
  googleListingUrl: "https://share.google/b6oCY0xbVOKBdQpYH",
  mmtUrl: "https://www.makemytrip.com/hotels/sunset_point_homestay-details-bir_billing.html",
  goibiboUrl: "https://www.goibibo.com/hotels/sunset-point-homestay-hotel-in-bir-6026446820887707629/",
  coordinates: { lat: 32.0422, lng: 76.7231 },
  whatsappPrefill:
    "Hi, I'm interested in booking a room at Sunset Point Homestay, Bir.",
  heroImage: "/images/property/october-valley.jpg",
  // Every real photo of the house — all of it is static assets served from
  // Vercel's CDN, so there is no server-memory cost to showing all of them.
  gallery: [
    "/images/property/october-valley.jpg",
    "/images/property/october-sunset.jpg",
    "/images/property/october-balcony.jpg",
    "/images/property/october-terrace.jpg",
    "/images/property/october-room.jpg",
    "/images/property/guest-bcc6f5.jpg",
    "/images/property/hero-listing.jpg",
    "/images/property/sunset-room.jpg",
    "/images/property/guest-2308938.jpg",
    "/images/property/guest-2309006.jpg",
    "/images/property/guest-2308854.jpg",
    "/images/property/guest-terrace-1.jpeg",
    "/images/property/guest-terrace-2.jpeg",
    "/images/property/guest-0587cf.jpg",
    "/images/property/guest-091105.jpg",
    "/images/property/guest-092449.jpg",
    "/images/property/guest-164643.jpg",
    "/images/property/guest-164646.jpg",
    "/images/property/guest-183602.jpg",
  ],
  // Shown in italics in the footer, out of gratitude to the homestay family.
  developerNote: `Feel free to book your stay through our website. This was built during my stay at Sunset Point Homestay out of curiosity and gratitude.

Our objective is to help you find these rooms at a cheaper price, book in advance with half of the total cost, and have direct communication with the owners.

Don't worry about the friction you feel during the booking — for any assistance or conflicts, reach out to us on chat. We will be happy to resolve your doubts and ensure you have a great stay and happy vacations, like I had.`,
} as const;

// Bir Billing is one of the world's top paragliding sites. We don't run
// these activities ourselves — we just connect interested guests with local,
// trusted operators so the whole thing stays safe and hassle-free.
export const ACTIVITIES = [
  {
    name: "Paragliding",
    description:
      "Bir Billing is a world-famous paragliding site. Tell us on WhatsApp and we'll connect you with trusted, licensed local pilots for a tandem flight from Billing.",
  },
  {
    name: "Bungee Jumping",
    description:
      "Nearby operators run bungee jumping for thrill-seekers. Let us know and we'll safely connect you with a trusted, verified guide — no need to search around on your own.",
  },
] as const;

export const SHARED_AMENITIES = [
  "High-speed Wi-Fi",
  "24-hr Hot Water/Geyser",
  "Smart TV",
  "Laundry Service (on request)",
  "Homemade Himachali Food on order",
  "Rooftop Sit-out",
  "Rooftop Café & Workation Terrace",
  "Free Parking",
  "Workstation",
] as const;

// Base nightly rates apply every day by default. Owners can still set special
// dates (weekends, holidays, festivals) from the admin panel — no automatic
// weekend surge is applied unless the owner sets one explicitly.
export const ROOM_CATALOG = [
  {
    slug: "forest-view-deluxe",
    name: "Forest View Balcony (101)",
    roomNumber: "101",
    sortOrder: 1,
    description:
      "A quiet balcony room looking into pine, deodar and the green fields below the house. Attached bath, a comfortable king bed, and the hush of Vill Kotli's forest edge.",
    basePrice: 1000,
    maxGuests: 2,
    bedType: "1 King Bed",
    sizeSqFt: 150,
    viewType: "Pine, deodar and village greenery",
    amenities: [
      ...SHARED_AMENITIES,
      "Private Balcony",
      "Attached Private Bath",
      "Peaceful pine view",
    ],
    images: [
      "/images/rooms/101/room-101-1.jpeg",
      "/images/rooms/101/room-101-2.jpeg",
      "/images/rooms/101/room-101-3.jpeg",
    ],
  },
  {
    slug: "family-suite",
    name: "Sunset View Balcony Top (102)",
    roomNumber: "102",
    sortOrder: 2,
    description:
      "A top-floor balcony room with a wide sit-out over Bir and the Billing ridge, looking straight at the sunset. A quiet, comfortable room for a couple.",
    basePrice: 1200,
    maxGuests: 2,
    bedType: "1 Double Bed",
    sizeSqFt: 280,
    viewType: "Sunset and valley view from the top-floor balcony",
    amenities: [
      ...SHARED_AMENITIES,
      "Private Balcony",
      "Mountain View Balcony",
      "Top-floor sunset outlook",
    ],
    images: [
      "/images/rooms/102/room-102-1.jpeg",
      "/images/rooms/102/room-102-2.jpeg",
      "/images/rooms/102/room-102-3.jpeg",
      "/images/rooms/102/room-102-4.jpeg",
    ],
  },
  {
    slug: "sunset-view-balcony",
    name: "Sunset View Balcony (103)",
    roomNumber: "103",
    sortOrder: 3,
    description:
      "The room guests book for the actual Bir sunset. Private balcony with a cane sit-out, Dhauladhar valley in front, and paragliders drifting over Kotli at last light.",
    basePrice: 1200,
    maxGuests: 2,
    bedType: "1 Double Bed",
    sizeSqFt: 150,
    viewType: "Direct sunset and valley from the private balcony",
    amenities: [
      ...SHARED_AMENITIES,
      "Private Balcony",
      "Mountain View Balcony",
      "Direct sunset outlook",
    ],
    images: [
      "/images/rooms/103/room-103-1.jpeg",
      "/images/rooms/103/room-103-2.jpeg",
      "/images/rooms/103/room-103-3.jpeg",
    ],
  },
  {
    slug: "standard-mountain",
    name: "Triple Bed Balcony, Forest View (104)",
    roomNumber: "104",
    sortOrder: 4,
    description:
      "A workation-friendly triple room with its own forest-view balcony, opening onto the Kotli hillside. High-speed Wi-Fi, mountain air, and a short walk to Bir Bus Stand.",
    basePrice: 1500,
    maxGuests: 3,
    bedType: "Triple Bed (1 Double + 1 Single)",
    sizeSqFt: 160,
    viewType: "Forest and mountain view balcony",
    amenities: [
      ...SHARED_AMENITIES,
      "Private Balcony",
      "Compact workation setup",
      "Mountain view window",
    ],
    images: [
      "/images/rooms/104/room-104-1.jpeg",
      "/images/rooms/104/room-104-2.jpeg",
      "/images/rooms/104/room-104-3.jpeg",
    ],
  },
] as const;
