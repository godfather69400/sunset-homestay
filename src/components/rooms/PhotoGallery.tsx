"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * Fullscreen slideshow used by both the room detail page and the room cards.
 * Shared by useLightbox() below so every "click a photo to enlarge" entry
 * point in the app gets identical behaviour (arrow keys, swipe, dots).
 */
function Lightbox({
  images,
  alt,
  open,
  index,
  onOpenChange,
  onIndexChange,
}: {
  images: string[];
  alt: string;
  open: boolean;
  index: number;
  onOpenChange: (open: boolean) => void;
  onIndexChange: (index: number) => void;
}) {
  const touchStartX = useRef<number | null>(null);

  const goPrev = useCallback(
    () => onIndexChange((index - 1 + images.length) % images.length),
    [index, images.length, onIndexChange],
  );
  const goNext = useCallback(
    () => onIndexChange((index + 1) % images.length),
    [index, images.length, onIndexChange],
  );

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") goPrev();
      if (event.key === "ArrowRight") goNext();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, goPrev, goNext]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-4xl border-none bg-black/95 p-0 text-white shadow-none sm:rounded-3xl"
        onTouchStart={(event) => {
          touchStartX.current = event.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(event) => {
          if (touchStartX.current === null) return;
          const delta = event.changedTouches[0]?.clientX - touchStartX.current;
          if (Math.abs(delta) > 40) {
            if (delta > 0) goPrev();
            else goNext();
          }
          touchStartX.current = null;
        }}
      >
        <DialogTitle className="sr-only">{alt} photo gallery</DialogTitle>
        <DialogDescription className="sr-only">Photo {index + 1} of {images.length}. Use the arrow buttons to browse.</DialogDescription>
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl sm:aspect-[16/10]">
          <Image
            src={images[index]}
            alt={alt}
            fill
            className="object-contain"
            sizes="(max-width: 1024px) 100vw, 1024px"
            priority
          />
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous photo"
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 transition hover:bg-black/70"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next photo"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 transition hover:bg-black/70"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs">
                {index + 1} / {images.length}
              </span>
            </>
          )}
        </div>
        {images.length > 1 && (
          <div className="flex items-center justify-center gap-1.5 pb-1">
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => onIndexChange(i)}
                aria-label={`Go to photo ${i + 1}`}
                className={cn(
                  "h-1.5 rounded-full bg-white/40 transition-all",
                  i === index ? "w-6 bg-white" : "w-1.5",
                )}
              />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Shared state + JSX for any component that wants a click-to-enlarge slideshow. */
export function usePhotoLightbox(images: string[], alt: string) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const gallery = images.length ? images : [];

  const openAt = useCallback((i: number) => {
    setIndex(i);
    setOpen(true);
  }, []);

  const lightbox = gallery.length ? (
    <Lightbox images={gallery} alt={alt} open={open} index={index} onOpenChange={setOpen} onIndexChange={setIndex} />
  ) : null;

  return { openAt, lightbox };
}

/**
 * Full gallery block for the room detail page: a large hero photo plus a
 * thumbnail strip, all of which open the same fullscreen slideshow.
 */
export function PhotoGallery({ images, alt }: { images: string[]; alt: string }) {
  const { openAt, lightbox } = usePhotoLightbox(images, alt);
  const [hero, ...rest] = images;
  if (!hero) return null;

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => openAt(0)}
        className="group relative block aspect-[16/10] w-full overflow-hidden rounded-3xl"
      >
        <Image
          src={hero}
          alt={alt}
          fill
          priority
          className="object-cover transition duration-300 group-hover:scale-[1.03]"
          sizes="(max-width: 1024px) 100vw, 60vw"
        />
        <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-xs text-white backdrop-blur">
          <Expand className="h-3.5 w-3.5" /> View all {images.length} photos
        </span>
      </button>
      {rest.length > 0 && (
        <div className={cn("grid gap-3", rest.length >= 3 ? "grid-cols-3" : "grid-cols-2")}>
          {rest.slice(0, 3).map((src, i) => (
            <button
              key={src}
              type="button"
              onClick={() => openAt(i + 1)}
              className="group relative aspect-square overflow-hidden rounded-2xl"
            >
              <Image
                src={src}
                alt=""
                fill
                className="object-cover transition duration-300 group-hover:scale-105"
                sizes="200px"
              />
            </button>
          ))}
        </div>
      )}
      {lightbox}
    </div>
  );
}

/**
 * Wraps any trigger (e.g. a room card's cover photo) so clicking it opens the
 * same fullscreen slideshow, starting at the first photo.
 */
export function GalleryTrigger({
  images,
  alt,
  className,
  children,
}: {
  images: string[];
  alt: string;
  className?: string;
  children: React.ReactNode;
}) {
  const { openAt, lightbox } = usePhotoLightbox(images, alt);
  if (!images.length) return <>{children}</>;

  return (
    <>
      <button type="button" onClick={() => openAt(0)} className={cn("block text-left", className)}>
        {children}
      </button>
      {lightbox}
    </>
  );
}
