import { NextResponse } from "next/server";
import { respond } from "@/lib/logger";
import { readBookingsByEmail } from "@/lib/bookings";
import { sendCodeReminder } from "@/lib/email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 3;
const attempts = new Map<string, number[]>();

export async function POST(request: Request) {
  const startedAt = Date.now();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(request, NextResponse.json(
      { error: "error: expected a JSON body with an email field." },
      { status: 400 },
    ), startedAt);
  }

  const email =
    typeof body === "object" && body !== null && "email" in body
      ? (body as { email: unknown }).email
      : undefined;
  if (typeof email !== "string" || !EMAIL_RE.test(email.trim())) {
    return respond(request, NextResponse.json(
      { error: "error: please enter a valid email address." },
      { status: 400 },
    ), startedAt);
  }

  const normalized = email.trim().toLowerCase();
  const now = Date.now();
  const recent = (attempts.get(normalized) ?? []).filter(
    (at) => now - at < WINDOW_MS,
  );
  if (recent.length >= MAX_PER_WINDOW) {
    return respond(request, NextResponse.json(
      { error: "error: too many code requests — try again later." },
      { status: 429 },
    ), startedAt);
  }
  recent.push(now);
  attempts.set(normalized, recent);

  // Only send when bookings exist — but always answer identically so the
  // endpoint can't be used to probe which emails have bookings.
  const bookings = await readBookingsByEmail(normalized);
  if (bookings.length > 0) {
    await sendCodeReminder(normalized, bookings);
  }
  return respond(request, NextResponse.json(
    { message: "if a booking exists for that email, its codes are on the way." },
  ), startedAt);
}
