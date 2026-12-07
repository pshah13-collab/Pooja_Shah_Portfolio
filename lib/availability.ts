import { prisma, isPrismaError } from "@/lib/prisma";

export type BlockedDay = {
  date: string;
  note?: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Strict YYYY-MM-DD: rejects impossible dates like 2027-02-30 that JS
 * Date would silently roll over into the next month. */
export function isValidDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(`${value}T12:00:00`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function toBlockedDay(row: {
  date: string;
  note: string | null;
}): BlockedDay {
  return { date: row.date, ...(row.note ? { note: row.note } : {}) };
}

export async function readAvailability(): Promise<BlockedDay[]> {
  const rows = await prisma.blockedDay.findMany({ orderBy: { date: "asc" } });
  return rows.map(toBlockedDay);
}

export async function addBlockedDay(
  date: string,
  note?: string,
): Promise<BlockedDay> {
  const existing = await prisma.blockedDay.findUnique({ where: { date } });
  if (existing) return toBlockedDay(existing);

  const row = await prisma.blockedDay.create({ data: { date, note } });
  return toBlockedDay(row);
}

export async function updateBlockedDay(
  date: string,
  patch: { date?: string; note?: string | null },
): Promise<BlockedDay | undefined> {
  try {
    const row = await prisma.blockedDay.update({
      where: { date },
      // Prisma ignores undefined fields; null clears the note — same
      // semantics as the previous JSON implementation.
      data: { date: patch.date, note: patch.note },
    });
    return toBlockedDay(row);
  } catch (error) {
    if (isPrismaError(error, "P2025")) return undefined;
    throw error;
  }
}

export async function removeBlockedDay(date: string): Promise<boolean> {
  try {
    await prisma.blockedDay.delete({ where: { date } });
    return true;
  } catch (error) {
    if (isPrismaError(error, "P2025")) return false;
    throw error;
  }
}
