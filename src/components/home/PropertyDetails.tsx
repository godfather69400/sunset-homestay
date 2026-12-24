import { PROPERTY } from "@/lib/constants";
import type { SiteSettings } from "@/lib/settings";

export function PropertyDetails({ settings }: { settings: SiteSettings }) {
  return (
    <section id="property" className="mx-auto mb-20 max-w-6xl px-4">
      <h2 className="font-serif text-3xl">Property details</h2>
      <p className="mt-2 max-w-3xl text-muted-foreground whitespace-pre-line">{settings.aboutProperty}</p>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <div id="location" className="scroll-mt-24 rounded-2xl border bg-card p-6">
          <h3 className="font-serif text-2xl">How to reach</h3>
          <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{settings.howToReach}</p>
        </div>
        <div className="rounded-2xl border bg-card p-6">
          <h3 className="font-serif text-2xl">Nearby</h3>
          <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
            {settings.nearbyPlaces.map((place) => (
              <li key={place}>{place}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-8 overflow-hidden rounded-3xl border">
        <iframe
          title="Sunset Point Homestay map"
          src="https://maps.google.com/maps?q=Sunset%20Point%20Home%20Stay%20And%20Food%20Corner%20Vill%20Kotli%20Bir&t=&z=16&ie=UTF8&iwloc=&output=embed"
          className="h-72 w-full border-0"
          loading="lazy"
        />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{PROPERTY.address}</p>
    </section>
  );
}

export function HousePolicies({ policies }: { policies: string[] }) {
  return (
    <div className="rounded-3xl bg-secondary p-8 text-secondary-foreground md:p-12 mt-8">
      <h3 className="font-serif text-2xl">House policies</h3>
      <ul className="mt-4 space-y-2 text-white/80">
        {policies.map((policy) => (
          <li key={policy}>{policy}</li>
        ))}
      </ul>
    </div>
  );
}
