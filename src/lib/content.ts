import { PROPERTY } from "./constants";

export const DEFAULT_HOUSE_POLICIES = [
  `Check-in ${PROPERTY.checkIn} · Check-out ${PROPERTY.checkOut}`,
  "Direct booking via UPI / cards — no MakeMyTrip or Airbnb commission.",
  "Calendars sync both ways so OTA reservations lock these dates automatically.",
  "Homemade Himachali meals and Baijnath taxi on request over WhatsApp.",
  "Free cancellation up to a few days before check-in — manage or cancel anytime from Manage booking.",
];

export const DEFAULT_ABOUT_PROPERTY = `Sunset Point Homestay sits in Vill Kotli, a short walk from Bir Bus Stand on the Billing Road. Four balcony rooms look out over pine, deodar and the Dhauladhar ridge — the same house, the same family, no hotel desk.

Vikrant Bhaiya and Seema Bhabhi run the homestay. Homemade Himachali food is cooked on order, the rooftop terrace is open for workation and sunset, and they will connect you with trusted local pilots if you want to paraglide from Billing.`;

export const DEFAULT_HOW_TO_REACH = `Closest railhead: Baijnath Paprola. From there a taxi to Vill Kotli takes about 30–40 minutes. Message us on WhatsApp and we will arrange a trusted driver.

By bus: alight at Bir Bus Stand. The homestay is a short walk into Vill Kotli, off Billing Road.

By air: Dharamshala (Gaggal) is the nearest airport, then a 2.5–3 hour drive via Palampur / Baijnath.`;

export const DEFAULT_NEARBY_PLACES = [
  "Bir Bus Stand — a few minutes' walk; shared jeeps and local buses.",
  "Billing take-off — world-famous paragliding ridge; we connect you with licensed tandem pilots.",
  "Chokling and Choughor monasteries — 10–15 minutes.",
  "Baijnath temple and railway — 30–40 minutes by taxi.",
];

export function linesToList(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
