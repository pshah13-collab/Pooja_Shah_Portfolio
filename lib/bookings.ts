import { prisma, isPrismaError } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";

export type BookingStatus = "requested" | "confirmed" | "declined";

// Who booked — from the related Visitor row, never copied onto Booking.
export type VisitorInfo = {
  id: string;
  name: string;
  email: string;
};

// One question the visitor asked — from the related Question rows.
export type QuestionInfo = {
  id: string;
  text: string;
  askedAt: string;
};

export type Booking = {
  id: string;
  code: string;
  company?: string;
  topic: string;
  slot: string;
  status: BookingStatus;
  // Video-call URL — host-set. Only surfaced to the code-holder once the
  // booking is confirmed (see sanitizeForVisitor).
  link?: string | null;
  createdAt: string;
  visitor: VisitorInfo;
  askedQuestions: QuestionInfo[];
};

// What the booking form collects. name/email create or update the Visitor;
// the questions draft is parsed into individual Question rows.
export type BookingInput = {
  name: string;
  email: string;
  company?: string;
  topic: string;
  questions?: string;
  slot: string;
};

// What public pages may see: only what slot math needs — no identity.
export type PublicBooking = {
  slot: string;
  status: BookingStatus;
};

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join(
    "",
  );
}

const bookingInclude = {
  visitor: true,
  askedQuestions: { orderBy: { createdAt: "asc" as const } },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{
  include: { visitor: true; askedQuestions: true };
}>;

function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    code: row.code,
    company: row.company ?? undefined,
    topic: row.topic,
    slot: row.slot.toISOString(),
    status: row.status,
    link: row.link ?? undefined,
    createdAt: row.createdAt.toISOString(),
    visitor: {
      id: row.visitor.id,
      name: row.visitor.name,
      email: row.visitor.email,
    },
    askedQuestions: row.askedQuestions.map((q) => ({
      id: q.id,
      text: q.text,
      askedAt: q.createdAt.toISOString(),
    })),
  };
}

/** What the booking's code-holder may see: full record, but the video-call
 * link only once the host has confirmed the booking. */
export function sanitizeForVisitor(booking: Booking): Booking {
  if (booking.status === "confirmed") return booking;
  return { ...booking, link: undefined };
}

/** "- question" draft lines → individual question texts. */
function parseQuestionDraft(draft?: string): string[] {
  if (!draft) return [];
  const seen = new Set<string>();
  const questions: string[] = [];
  for (const line of draft.split(/\r?\n/)) {
    const text = line.replace(/^\s*(?:[-*•+]|\d+[.)])\s+/, "").trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    questions.push(text);
  }
  return questions;
}

export async function readBookings(): Promise<Booking[]> {
  const rows = await prisma.booking.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: bookingInclude,
  });
  return rows.map(toBooking);
}

export async function readPublicBookings(): Promise<PublicBooking[]> {
  const rows = await prisma.booking.findMany({
    select: { slot: true, status: true },
  });
  return rows.map((row) => ({
    slot: row.slot.toISOString(),
    status: row.status,
  }));
}

export async function getBookingByCode(code: string): Promise<Booking | undefined> {
  const row = await prisma.booking.findFirst({
    where: { code: { equals: code.trim(), mode: "insensitive" } },
    include: bookingInclude,
  });
  return row ? toBooking(row) : undefined;
}

/** All of a visitor's non-declined bookings — used by the "resend my code"
 * email flow. Email is unique per visitor, so this never crosses accounts. */
export async function readBookingsByEmail(email: string): Promise<Booking[]> {
  const rows = await prisma.booking.findMany({
    where: {
      status: { not: "declined" },
      visitor: { email: { equals: email.trim(), mode: "insensitive" } },
    },
    orderBy: [{ slot: "asc" }],
    include: bookingInclude,
  });
  return rows.map(toBooking);
}

export async function isSlotTaken(slot: string, ignoreId?: string): Promise<boolean> {
  const count = await prisma.booking.count({
    where: {
      slot: new Date(slot),
      status: { not: "declined" },
      ...(ignoreId ? { id: { not: ignoreId } } : {}),
    },
  });
  return count > 0;
}

export async function appendBooking(input: BookingInput): Promise<Booking> {
  const questions = parseQuestionDraft(input.questions);

  // Codes are random; retry if one collides with an existing booking.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const row = await prisma.$transaction(async (tx) => {
        // One visitor per email; keep their name up to date.
        const visitor = await tx.visitor.upsert({
          where: { email: input.email.toLowerCase() },
          create: { email: input.email.toLowerCase(), name: input.name },
          update: { name: input.name },
        });

        return tx.booking.create({
          data: {
            code: generateCode(),
            company: input.company,
            topic: input.topic,
            slot: new Date(input.slot),
            visitorId: visitor.id,
            ...(questions.length > 0
              ? {
                  askedQuestions: {
                    create: questions.map((text) => ({ text })),
                  },
                }
              : {}),
          },
          include: bookingInclude,
        });
      });
      return toBooking(row);
    } catch (error) {
      if (!isPrismaError(error, "P2002") || attempt === 2) throw error;
    }
  }

  throw new Error("could not generate a unique booking code");
}

export async function updateBooking(
  id: string,
  patch: Partial<
    Pick<Booking, "company" | "topic" | "slot" | "status" | "link">
  >,
): Promise<Booking | undefined> {
  try {
    const row = await prisma.booking.update({
      where: { id },
      data: {
        ...(patch.company !== undefined ? { company: patch.company } : {}),
        ...(patch.topic !== undefined ? { topic: patch.topic } : {}),
        ...(patch.slot !== undefined ? { slot: new Date(patch.slot) } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.link !== undefined ? { link: patch.link } : {}),
      },
      include: bookingInclude,
    });
    return toBooking(row);
  } catch (error) {
    if (isPrismaError(error, "P2025")) return undefined;
    throw error;
  }
}

export async function deleteBooking(id: string): Promise<boolean> {
  try {
    await prisma.booking.delete({ where: { id } });
    return true;
  } catch (error) {
    if (isPrismaError(error, "P2025")) return false;
    throw error;
  }
}
