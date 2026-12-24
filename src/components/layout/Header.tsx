"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { PROPERTY } from "@/lib/constants";
import { cn } from "@/lib/utils";

export function Header() {
  const pathname = usePathname();
  const onHero = pathname === "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const sectionHref = (href: string) => onHero && href.startsWith("/#") ? href.slice(1) : href;
  const links = [
    { href: "/#rooms", label: "Rooms" }, { href: "/#stay", label: "Amenities" },
    { href: "/#gallery", label: "Gallery" }, { href: "/#experiences", label: "Experiences" },
    { href: "/#location", label: "Location" }, { href: "/#contact", label: "Contact" },
    { href: "/manage-booking", label: "Manage booking" },
  ];

  return (
    <header
      className={cn(
        "z-30",
        onHero ? "absolute inset-x-0 top-0" : "sticky top-0 border-b bg-background/90 backdrop-blur",
      )}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Link
          href="/"
          className={cn("font-serif text-lg md:text-xl", onHero ? "text-white drop-shadow" : "text-foreground")}
        >
          {PROPERTY.shortName}
        </Link>
        <Link
          href="/admin"
          aria-label="Owner dashboard"
          className={cn(
            "ml-auto mr-2 rounded-full px-3 py-2 text-sm font-medium lg:hidden",
            onHero ? "bg-white text-foreground" : "bg-primary text-primary-foreground",
          )}
        >
          <span className="sm:hidden">Owner login</span>
          <span className="hidden sm:inline">Owner dashboard</span>
        </Link>
        <nav aria-label="Main navigation" className={cn("hidden items-center gap-5 text-sm lg:flex", onHero ? "text-white/90" : "text-foreground")}>
          {links.map(link => <Link key={link.href} href={sectionHref(link.href)} className="py-2 hover:underline underline-offset-4">{link.label}</Link>)}
          <Link href="/admin" className={cn("rounded-full px-4 py-2 font-medium", onHero ? "bg-white text-foreground" : "bg-primary text-primary-foreground")}>Owner dashboard</Link>
        </nav>
        <button type="button" aria-label={menuOpen ? "Close navigation" : "Open navigation"} aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen(!menuOpen)} className={cn("rounded-full border p-3 lg:hidden", onHero ? "border-white/40 text-white" : "text-foreground")}>
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {menuOpen && <nav id="mobile-navigation" aria-label="Mobile navigation" className="mx-4 rounded-2xl border bg-background p-3 text-foreground shadow-soft lg:hidden">
        {links.map(link => <Link key={link.href} href={sectionHref(link.href)} onClick={() => setMenuOpen(false)} className="block rounded-lg px-4 py-3 hover:bg-muted">{link.label}</Link>)}
      </nav>}
    </header>
  );
}
