import { prisma } from "./prisma";
import { PROPERTY } from "./constants";
import { displayGuestName, toDateKey } from "./utils";

export type PublicReview = {
  id: string;
  rating: number;
  comment: string;
  guestName: string;
  roomName: string;
  createdAt: string;
};

export type ReviewSummary = {
  googleUrl: string;
  average: number | null;
  count: number;
  reviews: PublicReview[];
};

export async function getPublishedReviews(): Promise<ReviewSummary> {
  const empty: ReviewSummary = {
    googleUrl: PROPERTY.googleListingUrl,
    average: null,
    count: 0,
    reviews: [],
  };

  try {
    const [reviews, aggregate] = await Promise.all([
      prisma.review.findMany({
        where: { published: true },
        orderBy: { createdAt: "desc" },
        take: 24,
        select: {
          id: true,
          rating: true,
          comment: true,
          guestName: true,
          roomName: true,
          createdAt: true,
        },
      }),
      prisma.review.aggregate({
        where: { published: true },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);

    return {
      googleUrl: PROPERTY.googleListingUrl,
      average: aggregate._avg.rating ? Math.round(aggregate._avg.rating * 10) / 10 : null,
      count: aggregate._count._all,
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        guestName: displayGuestName(review.guestName),
        roomName: review.roomName,
        createdAt: toDateKey(review.createdAt),
      })),
    };
  } catch (error) {
    console.warn("Could not load reviews", error);
    return empty;
  }
}
