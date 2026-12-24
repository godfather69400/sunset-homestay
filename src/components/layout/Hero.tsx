import Image from "next/image";
import Link from "next/link";
import { ArrowDown, MapPin } from "lucide-react";
import { PROPERTY } from "@/lib/constants";

export function Hero() {
  return (
    <section className="relative isolate min-h-[85svh] overflow-hidden bg-secondary">
      <Image
        src={PROPERTY.heroImage}
        alt="Sunset over Vill Kotli from Sunset Point Homestay, Bir"
        fill
        priority
        className="object-cover object-[center_60%]"
        sizes="100vw"
      />
      <div className="hero-overlay absolute inset-0" />
      <div className="relative mx-auto flex min-h-[85svh] max-w-6xl flex-col justify-end px-5 pb-28 pt-44 text-white md:pb-32">
        <p className="mb-3 inline-flex items-center gap-2 text-sm uppercase tracking-[0.2em] text-white/80">
          <MapPin className="h-4 w-4" />
          A hillside home in Bir, Himachal Pradesh
        </p>
        <h1 className="max-w-3xl font-serif text-5xl leading-[1.08] tracking-tight sm:text-6xl md:text-7xl">
          Slow mornings.<br />Golden evenings.
        </h1>
        <p className="mt-5 max-w-lg text-lg leading-relaxed text-white/90">
          Settle into Sunset Point Homestay. Mountain views, a terrace to linger on, and a little more time for yourself.
        </p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Link href="#find-stay" className="inline-flex items-center gap-3 rounded-full bg-background px-6 py-3 text-sm font-medium text-foreground hover:bg-white">Find your stay <ArrowDown className="h-4 w-4" /></Link>
          <a href={`https://wa.me/${PROPERTY.phoneDigits}?text=${encodeURIComponent(PROPERTY.whatsappPrefill)}`} className="rounded-full border border-white/60 px-6 py-3 text-sm font-medium hover:bg-white/10">Talk to the owner</a>
        </div>
      </div>
    </section>
  );
}
