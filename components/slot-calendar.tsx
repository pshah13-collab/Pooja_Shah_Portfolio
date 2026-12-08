"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { Slot } from "@/lib/slots";
import { HOST_TIME_ZONE, ptDayKey } from "@/lib/slots";

const subscribe = () => () => {};

const dayFmt = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: HOST_TIME_ZONE,
});
const timeFmt = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: HOST_TIME_ZONE,
});
const monthFmt = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function SlotCalendar({
  slots,
  selected,
  onSelect,
  emptyText = "no open slots right now — email me instead.",
}: {
  slots: Slot[];
  selected?: string | null;
  onSelect: (iso: string) => void;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [monthIndex, setMonthIndex] = useState(0);
  const [pickedDay, setPickedDay] = useState<string | null>(null);

  const visitorZone = useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => null,
  );
  const showLocalTime = Boolean(visitorZone && visitorZone !== HOST_TIME_ZONE);

  const byDay = useMemo(() => {
    const map = new Map<string, Slot[]>();
    for (const slot of slots) {
      const key = ptDayKey(new Date(slot.iso));
      const list = map.get(key);
      if (list) list.push(slot);
      else map.set(key, [slot]);
    }
    return map;
  }, [slots]);

  const months = useMemo(
    () => [...new Set([...byDay.keys()].map((key) => key.slice(0, 7)))].sort(),
    [byDay],
  );
  const monthKey = months[Math.min(monthIndex, months.length - 1)] ?? null;

  const grid = useMemo(() => {
    if (!monthKey) return null;
    const [y, m] = monthKey.split("-").map(Number);
    const startWeekday = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: (string | null)[] = Array.from(
      { length: startWeekday },
      () => null,
    );
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(`${monthKey}-${String(d).padStart(2, "0")}`);
    }
    return cells;
  }, [monthKey]);

  const selectedDay = selected ? ptDayKey(new Date(selected)) : null;

  if (slots.length === 0) {
    return <p className="text-sm text-foreground/50">{emptyText}</p>;
  }

  function pick(iso: string) {
    onSelect(iso);
    setOpen(false);
    setPickedDay(null);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={`w-full rounded-md border px-3 py-2.5 text-left text-sm transition-colors ${
          selected
            ? "border-accent bg-accent/15 text-accent-bright"
            : "border-accent/30 bg-black/30 text-foreground/70 hover:border-accent/60"
        }`}
      >
        {selected
          ? `${dayFmt.format(new Date(selected))} · ${timeFmt.format(new Date(selected))} PT ▾`
          : "pick a date & time — click to open the calendar ▾"}
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-20 mt-2 rounded-lg border border-accent/30 bg-black/90 p-3 shadow-xl backdrop-blur">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMonthIndex((value) => Math.max(0, value - 1))}
              disabled={monthIndex <= 0}
              className="px-2 text-accent-bright transition-colors hover:text-accent disabled:opacity-30"
              aria-label="previous month"
            >
              ‹
            </button>
            <p className="text-sm text-foreground/80">
              {monthKey
                ? monthFmt.format(new Date(`${monthKey}-01T12:00:00Z`))
                : ""}
            </p>
            <button
              type="button"
              onClick={() =>
                setMonthIndex((value) =>
                  Math.min(months.length - 1, value + 1),
                )
              }
              disabled={monthIndex >= months.length - 1}
              className="px-2 text-accent-bright transition-colors hover:text-accent disabled:opacity-30"
              aria-label="next month"
            >
              ›
            </button>
          </div>

          <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <span key={i} className="py-1 text-foreground/35">
                {d}
              </span>
            ))}
            {grid?.map((dayKey, i) => {
              if (!dayKey) return <span key={`pad-${i}`} />;
              const daySlots = byDay.get(dayKey) ?? [];
              const isPicked = pickedDay === dayKey;
              const hasSelection = selectedDay === dayKey;
              return (
                <button
                  key={dayKey}
                  type="button"
                  disabled={daySlots.length === 0}
                  onClick={() =>
                    setPickedDay(isPicked ? null : dayKey)
                  }
                  aria-pressed={isPicked}
                  className={`rounded-md py-1.5 text-sm transition-colors ${
                    isPicked || hasSelection
                      ? "bg-accent/25 text-accent-bright"
                      : daySlots.length > 0
                        ? "text-foreground/80 hover:bg-accent/10"
                        : "text-foreground/20"
                  } ${daySlots.length > 0 ? "cursor-pointer" : "cursor-not-allowed"}`}
                >
                  {Number(dayKey.slice(8))}
                </button>
              );
            })}
          </div>

          {pickedDay && (
            <div className="mt-3 border-t border-accent/15 pt-3">
              <p className="text-xs text-foreground/50">
                {dayFmt.format(new Date(byDay.get(pickedDay)![0].iso))} — pick
                a time (Pacific):
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(byDay.get(pickedDay) ?? []).map((slot) => (
                  <button
                    key={slot.iso}
                    type="button"
                    onClick={() => pick(slot.iso)}
                    className={`rounded-md border px-3 py-1.5 text-sm transition-colors ${
                      selected === slot.iso
                        ? "border-accent bg-accent/15 text-accent-bright"
                        : "border-accent/30 text-foreground/80 hover:border-accent/60"
                    }`}
                  >
                    {timeFmt.format(new Date(slot.iso))} PT
                    {showLocalTime && (
                      <span className="block text-xs text-foreground/40">
                        ={" "}
                        {new Date(slot.iso).toLocaleString("en-US", {
                          hour: "numeric",
                          minute: "2-digit",
                        })}{" "}
                        your time
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setPickedDay(null);
              }}
              className="text-xs text-foreground/50 transition-colors hover:text-foreground"
            >
              [ close ]
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
