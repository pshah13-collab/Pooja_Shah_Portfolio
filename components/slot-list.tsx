"use client";

import { useSyncExternalStore } from "react";
import type { Slot } from "@/lib/slots";
import { HOST_TIME_ZONE } from "@/lib/slots";

const subscribe = () => () => {};

export function SlotList({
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
  // The visitor's timezone only exists on the client: null on the server
  // snapshot (and during hydration), the real zone afterwards — no mismatch.
  const visitorZone = useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => null,
  );
  const showLocalTime = Boolean(visitorZone && visitorZone !== HOST_TIME_ZONE);

  if (slots.length === 0) {
    return <p className="text-sm text-foreground/50">{emptyText}</p>;
  }

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {slots.map((slot) => (
        <button
          key={slot.iso}
          type="button"
          onClick={() => onSelect(slot.iso)}
          className={`rounded-md border px-3 py-2.5 text-left text-sm transition-colors ${
            selected === slot.iso
              ? "border-accent bg-accent/15 text-accent-bright"
              : "border-accent/20 bg-black/30 text-foreground/75 hover:border-accent/50"
          }`}
        >
          {slot.label}
          {showLocalTime && (
            <span className="block text-xs text-foreground/40">
              ={" "}
              {new Date(slot.iso).toLocaleString("en-US", {
                weekday: "short",
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
              your time
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
