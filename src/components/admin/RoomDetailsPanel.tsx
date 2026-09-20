"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { linesToList } from "@/lib/content";

type RoomDraft = {
  id: string;
  slug: string;
  name: string;
  description: string;
  bedType: string;
  maxGuests: number;
  viewType: string;
  amenitiesText: string;
};

export function RoomDetailsPanel() {
  const [rooms, setRooms] = useState<RoomDraft[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/rooms")
      .then((res) => res.json())
      .then((data) => {
        setRooms(
          (data.rooms ?? []).map((room: {
            id: string;
            slug: string;
            name: string;
            description: string;
            bedType: string;
            maxGuests: number;
            viewType: string;
            amenities: string[];
          }) => ({
            id: room.id,
            slug: room.slug,
            name: room.name,
            description: room.description,
            bedType: room.bedType,
            maxGuests: room.maxGuests,
            viewType: room.viewType,
            amenitiesText: (room.amenities ?? []).join("\n"),
          })),
        );
      })
      .catch(() => {});
  }, []);

  function update(id: string, patch: Partial<RoomDraft>) {
    setRooms((current) => current.map((room) => (room.id === id ? { ...room, ...patch } : room)));
  }

  async function save(room: RoomDraft) {
    const amenities = linesToList(room.amenitiesText);
    if (amenities.length < 1) {
      toast.error("Add at least one amenity");
      return;
    }
    if (room.name.trim().length < 3) {
      toast.error("Room name is too short");
      return;
    }
    setSavingId(room.id);
    try {
      const res = await fetch("/api/admin/rooms/details", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: room.id,
          name: room.name,
          description: room.description,
          bedType: room.bedType,
          maxGuests: room.maxGuests,
          viewType: room.viewType,
          amenities,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "Could not save room details");
        return;
      }
      toast.success(`${room.name} updated`);
    } finally {
      setSavingId(null);
    }
  }

  if (!rooms.length) {
    return <p className="text-sm text-muted-foreground">Loading rooms…</p>;
  }

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-5 lg:col-span-2">
      <h2 className="font-serif text-2xl">Room details & amenities</h2>
      <p className="text-sm text-muted-foreground">
        Edit the room name/number, description, bed type, guest count and amenities guests see on the website.
        Amenities are one per line. Saving here stops deploys from overwriting those fields.
      </p>
      {rooms.map((room) => (
        <div key={room.id} className="space-y-3 border-b pb-6 last:border-b-0 last:pb-0">
          <div>
            <Label>Room name / number</Label>
            <Input
              className="mt-1"
              value={room.name}
              onChange={(event) => update(room.id, { name: event.target.value })}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Shown to guests everywhere on the site. The page link (/rooms/{room.slug}) stays the same even if you
              rename the room.
            </p>
          </div>
          <div>
            <Label>Description</Label>
            <Textarea
              className="mt-1"
              rows={4}
              value={room.description}
              onChange={(event) => update(room.id, { description: event.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Bed type</Label>
              <Input
                className="mt-1"
                value={room.bedType}
                onChange={(event) => update(room.id, { bedType: event.target.value })}
              />
            </div>
            <div>
              <Label>Max guests</Label>
              <Input
                className="mt-1"
                type="number"
                min={1}
                max={8}
                value={room.maxGuests}
                onChange={(event) => update(room.id, { maxGuests: Number(event.target.value) })}
              />
            </div>
            <div>
              <Label>View</Label>
              <Input
                className="mt-1"
                value={room.viewType}
                onChange={(event) => update(room.id, { viewType: event.target.value })}
              />
            </div>
          </div>
          <div>
            <Label>Amenities (one per line)</Label>
            <Textarea
              className="mt-1"
              rows={6}
              value={room.amenitiesText}
              onChange={(event) => update(room.id, { amenitiesText: event.target.value })}
            />
          </div>
          <Button onClick={() => save(room)} disabled={savingId === room.id}>
            Save {room.name}
          </Button>
        </div>
      ))}
    </section>
  );
}
