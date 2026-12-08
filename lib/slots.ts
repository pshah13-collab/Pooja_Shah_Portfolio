export type Slot = { iso: string; label: string };

/** Host timezone: slots are anchored to 12:30 / 17:30 PT regardless of
 * where the visitor browses from. */
export const HOST_TIME_ZONE = "America/Los_Angeles";

const SLOT_TIMES: [number, number][] = [
  [12, 30],
  [17, 30],
];

/** YYYY-MM-DD of the instant in the host's timezone — matches the admin's
 * blocked-day dates. */
export function ptDayKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: HOST_TIME_ZONE,
  }).format(date);
}

/** The UTC instant whose wall-clock time in PT is h:m on dayISO. DST-safe:
 * try both standard and daylight offsets, keep the one that round-trips. */
function ptSlotInstant(dayISO: string, h: number, m: number): Date | null {
  const hh = String(h).padStart(2, "0");
  const mm = String(m).padStart(2, "0");
  for (const offset of ["-08:00", "-07:00"]) {
    const candidate = new Date(Date.parse(`${dayISO}T${hh}:${mm}:00${offset}`));
    if (Number.isNaN(candidate.getTime())) continue;
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: HOST_TIME_ZONE,
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(candidate);
    const gotH = Number(parts.find((p) => p.type === "hour")?.value);
    const gotM = Number(parts.find((p) => p.type === "minute")?.value);
    if (gotH === h && gotM === m) return candidate;
  }
  return null;
}

export function buildSlots(
  taken: Set<string>,
  blockedDays: Set<string> = new Set(),
  weeks = 3,
): Slot[] {
  const slots: Slot[] = [];
  const target = Math.min(Math.max(weeks, 1), 8) * 10;
  // Anchor the day iteration to PT so "tomorrow" means the host's tomorrow.
  const anchor = new Intl.DateTimeFormat("en-CA", {
    timeZone: HOST_TIME_ZONE,
  }).format(new Date());
  const day = new Date(Date.parse(`${anchor}T12:00:00-08:00`));
  let scanned = 0;
  while (slots.length < target && scanned < 60) {
    scanned += 1;
    day.setUTCDate(day.getUTCDate() + 1);
    const dayISO = ptDayKey(day);
    const weekday = day.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    if (blockedDays.has(dayISO)) continue;
    for (const [h, m] of SLOT_TIMES) {
      if (slots.length >= target) break;
      const slot = ptSlotInstant(dayISO, h, m);
      if (!slot) continue;
      if (slot.getTime() < Date.now() + 2 * 60 * 60 * 1000) continue;
      const iso = slot.toISOString();
      if (taken.has(iso)) continue;
      slots.push({
        iso,
        label: slot.toLocaleString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: HOST_TIME_ZONE,
          timeZoneName: "short",
        }),
      });
    }
  }
  return slots;
}
