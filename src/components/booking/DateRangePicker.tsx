"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { DateRange } from "react-day-picker";
import { CalendarDays } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { eachNight, parseDateKey, todayKeyIst, toDateKey } from "@/lib/utils";

type DateRangePickerProps = {
  checkIn?: string;
  checkOut?: string;
  bookedDates?: string[];
  availabilityKnown?: boolean;
  availabilityThrough?: string;
  onChange: (range: { checkIn?: string; checkOut?: string }) => void;
  numberOfMonths?: number;
};

export function DateRangePicker({
  checkIn,
  checkOut,
  bookedDates = [],
  availabilityKnown = false,
  availabilityThrough,
  onChange,
  numberOfMonths = 1,
}: DateRangePickerProps) {
  const selected: DateRange | undefined = useMemo(() => {
    const from = checkIn ? parseDateKey(checkIn) : undefined;
    const to = checkOut ? parseDateKey(checkOut) : undefined;
    if (!from && !to) return undefined;
    return { from: from ?? undefined, to: to ?? undefined };
  }, [checkIn, checkOut]);

  const [rangeError, setRangeError] = useState("");
  const [open, setOpen] = useState(false);
  const booked = useMemo(() => new Set(bookedDates), [bookedDates]);
  const today = parseDateKey(todayKeyIst())!;
  const choosingEnd = Boolean(checkIn && !checkOut);
  const label = selected?.from && selected.to
    ? `${format(selected.from, "dd MMM")} - ${format(selected.to, "dd MMM")}`
    : selected?.from ? `${format(selected.from, "dd MMM")} - choose checkout` : "Select dates";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="h-12 w-full justify-start rounded-2xl font-normal">
          <CalendarDays className="mr-2 h-4 w-4" />
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2" align="start">
        <Calendar
          mode="range"
          selected={selected}
          numberOfMonths={numberOfMonths}
          disabled={date => date < today || (!choosingEnd && booked.has(toDateKey(date)))}
          modifiers={{ occupied: date => booked.has(toDateKey(date)), available: date => availabilityKnown && date >= today && (!availabilityThrough || toDateKey(date) <= availabilityThrough) && !booked.has(toDateKey(date)) }}
          modifiersClassNames={{ occupied: "text-rose-700 bg-rose-50", available: "text-emerald-800 bg-emerald-50" }}
          defaultMonth={selected?.from ?? today}
          onSelect={(_, clicked) => {
            setRangeError("");
            const clickedKey = toDateKey(clicked);
            if (choosingEnd && selected?.from && clicked > selected.from) {
              if (eachNight(selected.from, clicked).some(night => booked.has(toDateKey(night)))) {
                setRangeError("There is an unavailable night in that range. Choose an earlier checkout or a new check-in.");
                return;
              }
              onChange({ checkIn, checkOut: clickedKey });
              setOpen(false);
            } else if (!booked.has(clickedKey)) {
              onChange({ checkIn: clickedKey, checkOut: undefined });
            }
          }}
        />
        {rangeError && <p role="alert" className="max-w-xs px-3 pb-2 text-xs text-destructive">{rangeError}</p>}
        <p className="max-w-xs px-3 pb-2 text-xs text-muted-foreground">
          Check-in 12:00 PM &middot; Check-out 10:00 AM. {availabilityKnown ? "Green nights have capacity; red nights do not. You can check out on a red date." : "Choose check-in, then checkout. Live availability is checked for your full stay."}
        </p>
      </PopoverContent>
    </Popover>
  );
}
