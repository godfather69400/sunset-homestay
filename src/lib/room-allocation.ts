export type RoomOption = {
  roomId: string;
  name: string;
  maxGuests: number;
  totalAmount: number;
  available: boolean;
};

export type RoomAllocation = { roomId: string; guests: number };

export function allocateGuests(rooms: RoomOption[], guests: number): RoomAllocation[] | null {
  if (rooms.length > guests || rooms.reduce((sum, room) => sum + room.maxGuests, 0) < guests) return null;
  let remaining = guests;
  return rooms.map((room, index) => {
    const count = Math.min(room.maxGuests, remaining - (rooms.length - index - 1));
    remaining -= count;
    return { roomId: room.roomId, guests: count };
  });
}

// A property has a small number of individually bookable rooms. Return feasible
// combinations, preferring the fewest rooms, then lowest total price.
export function roomCombinations(rooms: RoomOption[], guests: number) {
  const available = rooms.filter(room => room.available);
  const combinations: { rooms: RoomAllocation[]; totalAmount: number; capacity: number }[] = [];
  function visit(index: number, selected: RoomOption[], capacity: number, totalAmount: number) {
    if (capacity >= guests) {
      const allocation = allocateGuests(selected, guests);
      if (allocation) combinations.push({ rooms: allocation, totalAmount, capacity });
      return;
    }
    if (index === available.length || selected.length >= guests) return;
    visit(index + 1, selected, capacity, totalAmount);
    const room = available[index];
    visit(index + 1, [...selected, room], capacity + room.maxGuests, totalAmount + room.totalAmount);
  }
  visit(0, [], 0, 0);
  return combinations.sort((a, b) => a.rooms.length - b.rooms.length || a.totalAmount - b.totalAmount || a.capacity - b.capacity);
}
