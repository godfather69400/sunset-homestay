"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { linesToList } from "@/lib/content";

export function WebsiteContentPanel() {
  const [policies, setPolicies] = useState("");
  const [about, setAbout] = useState("");
  const [howToReach, setHowToReach] = useState("");
  const [nearby, setNearby] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((res) => res.json())
      .then((data) => {
        setPolicies((data.housePolicies ?? []).join("\n"));
        setAbout(data.aboutProperty ?? "");
        setHowToReach(data.howToReach ?? "");
        setNearby((data.nearbyPlaces ?? []).join("\n"));
      })
      .catch(() => {});
  }, []);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          housePolicies: linesToList(policies),
          aboutProperty: about,
          howToReach,
          nearbyPlaces: linesToList(nearby),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not save website copy");
        return;
      }
      toast.success("Website copy saved — guests will see this on the home page");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">House policies</h2>
        <p className="text-sm text-muted-foreground">
          One policy per line. Shown on the home page under Book direct and save. Use this for check-in times, meals,
          extra guests, quiet hours — whatever you want guests to know.
        </p>
        <Textarea value={policies} onChange={(event) => setPolicies(event.target.value)} rows={8} />
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">About the property</h2>
        <p className="text-sm text-muted-foreground">A short note about the house, the family, and the stay.</p>
        <Textarea value={about} onChange={(event) => setAbout(event.target.value)} rows={8} />
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">How to reach</h2>
        <p className="text-sm text-muted-foreground">Taxi from Baijnath, bus stand walk, airport — write it in your words.</p>
        <Textarea value={howToReach} onChange={(event) => setHowToReach(event.target.value)} rows={8} />
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="font-serif text-2xl">Nearby places</h2>
        <p className="text-sm text-muted-foreground">One place per line. Example: Billing take-off — 20 minutes by taxi.</p>
        <Textarea value={nearby} onChange={(event) => setNearby(event.target.value)} rows={8} />
      </section>
      <div className="lg:col-span-2">
        <Button onClick={save} disabled={saving}>
          Save website copy
        </Button>
      </div>
    </div>
  );
}

type AdminReview = {
  id: string;
  rating: number;
  comment: string;
  guestName: string;
  roomName: string;
  published: boolean;
  createdAt: string;
  bookingNumber: string;
};

export function ReviewsModerationPanel() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/reviews");
      const data = await res.json();
      setReviews(data.reviews ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function toggle(review: AdminReview) {
    const res = await fetch("/api/admin/reviews", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: review.id, published: !review.published }),
    });
    if (!res.ok) {
      toast.error("Could not update review");
      return;
    }
    toast.success(review.published ? "Hidden from the website" : "Published on the website");
    await load();
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5">
      <h2 className="font-serif text-2xl">Reviews</h2>
      <p className="text-sm text-muted-foreground">
        Only guests with a paid, completed stay can rate the homestay. Hide a review if it is abusive — it stays in
        this list either way. Google reviews stay on Google; this list is for the website.
      </p>
      {loading ? (
        <p className="text-sm text-muted-foreground">Loading reviews…</p>
      ) : reviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">No on-site reviews yet.</p>
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <div key={review.id} className="rounded-xl border p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {review.rating}/5 · {review.guestName}
                </strong>
                <span className="text-xs text-muted-foreground">
                  {review.roomName} · {review.bookingNumber}
                </span>
              </div>
              <p className="mt-2">{review.comment}</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => toggle(review)}>
                {review.published ? "Hide" : "Publish"}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
