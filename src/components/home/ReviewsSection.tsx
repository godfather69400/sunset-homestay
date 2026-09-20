import { Star } from "lucide-react";
import type { ReviewSummary } from "@/lib/reviews";

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((value) => (
        <Star
          key={value}
          className={`h-4 w-4 ${value <= rating ? "fill-primary text-primary" : "text-muted-foreground/40"}`}
        />
      ))}
    </span>
  );
}

export function ReviewsSection({ summary }: { summary: ReviewSummary }) {
  return (
    <section id="reviews" className="mx-auto mb-20 max-w-6xl px-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl">Guest reviews</h2>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Verified reviews from guests who booked and stayed through this website. Google reviews are linked as well
            — both matter, but only a completed stay can rate us here.
          </p>
        </div>
        <div className="text-right">
          {summary.count > 0 && summary.average ? (
            <p className="font-serif text-3xl">
              {summary.average.toFixed(1)}
              <span className="ml-2 text-base font-sans text-muted-foreground">/ 5 · {summary.count} review{summary.count === 1 ? "" : "s"}</span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No on-site reviews yet</p>
          )}
          <a
            href={summary.googleUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-sm underline underline-offset-4"
          >
            Read us on Google
          </a>
        </div>
      </div>

      {summary.reviews.length > 0 ? (
        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {summary.reviews.map((review) => (
            <article key={review.id} className="rounded-2xl border bg-card p-5">
              <div className="flex items-center justify-between gap-3">
                <Stars rating={review.rating} />
                <span className="text-xs text-muted-foreground">{review.roomName}</span>
              </div>
              <p className="mt-3 text-sm">{review.comment}</p>
              <p className="mt-3 text-xs text-muted-foreground">
                {review.guestName} · verified stay
              </p>
            </article>
          ))}
        </div>
      ) : (
        <p className="mt-6 rounded-2xl border bg-muted/40 p-5 text-sm text-muted-foreground">
          After checkout, guests can leave a rating from Manage booking using their booking ID. Until then, see what
          travellers have written on{" "}
          <a href={summary.googleUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            Google
          </a>
          .
        </p>
      )}
    </section>
  );
}
