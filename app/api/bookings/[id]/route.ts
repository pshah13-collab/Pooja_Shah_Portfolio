import { NextResponse } from "next/server";
import { respond } from "@/lib/logger";
import {
  deleteBooking,
  isSlotTaken,
  readBookings,
  updateBooking,
  type BookingStatus,
} from "@/lib/bookings";

type Params = { params: Promise<{ id: string }> };

const STATUSES: BookingStatus[] = ["requested", "confirmed", "declined"];

export async function PUT(request: Request, { params }: Params) {
  const startedAt = Date.now();
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(request, NextResponse.json(
      { error: "error: expected a JSON object with code and/or slot fields." },
      { status: 400 },
    ), startedAt);
  }

  if (typeof body !== "object" || body === null) {
    return respond(request, NextResponse.json(
      { error: "error: expected a JSON object with code and/or slot fields." },
      { status: 400 },
    ), startedAt);
  }

  const fields = body as Record<string, unknown>;
  const bookings = await readBookings();
  const booking = bookings.find((b) => b.id === id);
  if (!booking) {
    return respond(request, NextResponse.json(
      { error: `error: no booking with id ${id}.` },
      { status: 404 },
    ), startedAt);
  }

  // Visitor capability: the booking code may arrive in the body or the query
  // string (the scheduler's reschedule/cancel flow uses ?code=). Both are
  // checked the same way DELETE does; no code at all means the host path.
  const queryCode = new URL(request.url).searchParams.get("code") ?? "";
  const bodyCode = typeof fields.code === "string" ? fields.code.trim() : "";
  const visitorCode = bodyCode || queryCode.trim();

  if (visitorCode) {
    if (visitorCode.toUpperCase() !== booking.code.toUpperCase()) {
      return respond(request, NextResponse.json(
        { error: "error: that code does not match this booking." },
        { status: 403 },
      ), startedAt);
    }
  }

  const patch: Record<string, unknown> = {};

  if (fields.slot !== undefined) {
    const slot = typeof fields.slot === "string" ? fields.slot.trim() : "";
    const slotTime = new Date(slot);
    if (!slot || Number.isNaN(slotTime.getTime()) || slotTime.getTime() <= Date.now()) {
      return respond(request, NextResponse.json(
        { error: "error: slot must be a valid future datetime (ISO 8601)." },
        { status: 400 },
      ), startedAt);
    }
    try {
      if (await isSlotTaken(slot, id)) {
        return respond(request, NextResponse.json(
          { error: "error: that slot was just booked — pick another one." },
          { status: 409 },
        ), startedAt);
      }
    } catch {
      return respond(request, NextResponse.json(
        { error: "error: could not check that slot. please try again." },
        { status: 500 },
      ), startedAt);
    }
    patch.slot = slot;
  }

  if (fields.status !== undefined) {
    if (visitorCode) {
      return respond(request, NextResponse.json(
        { error: "error: status can only be changed by the host." },
        { status: 403 },
      ), startedAt);
    }
    if (!STATUSES.includes(fields.status as BookingStatus)) {
      return respond(request, NextResponse.json(
        {
          error:
            'error: status must be "requested", "confirmed", or "declined".',
        },
        { status: 400 },
      ), startedAt);
    }
    patch.status = fields.status;
  }

  if (fields.link !== undefined) {
    // Host-set video-call URL. Empty string or null clears it; anything
    // else must be a real http(s) URL.
    if (visitorCode) {
      return respond(request, NextResponse.json(
        { error: "error: the call link can only be set by the host." },
        { status: 403 },
      ), startedAt);
    }
    const raw = fields.link;
    if (raw === null || raw === "") {
      patch.link = null;
    } else if (typeof raw === "string") {
      const text = raw.trim();
      if (text.length > 500) {
        return respond(request, NextResponse.json(
          { error: "error: link must be at most 500 characters." },
          { status: 400 },
        ), startedAt);
      }
      let parsed: URL;
      try {
        parsed = new URL(text);
      } catch {
        return respond(request, NextResponse.json(
          { error: "error: link must be a valid http(s) URL." },
          { status: 400 },
        ), startedAt);
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return respond(request, NextResponse.json(
          { error: "error: link must start with http:// or https://." },
          { status: 400 },
        ), startedAt);
      }
      patch.link = text;
    } else {
      return respond(request, NextResponse.json(
        { error: "error: link must be a URL string or null to clear it." },
        { status: 400 },
      ), startedAt);
    }
  }

  if (Object.keys(patch).length === 0) {
    return respond(request, NextResponse.json(
      { error: "error: nothing to update." },
      { status: 400 },
    ), startedAt);
  }

  try {
    const updated = await updateBooking(id, patch);
    return respond(request, NextResponse.json(updated), startedAt);
  } catch {
    return respond(request, NextResponse.json(
      { error: "error: could not save the booking. please try again." },
      { status: 500 },
    ), startedAt);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const startedAt = Date.now();
  const { id } = await params;
  const code = new URL(request.url).searchParams.get("code") ?? "";

  const bookings = await readBookings();
  const booking = bookings.find((b) => b.id === id);
  if (!booking) {
    return respond(request, NextResponse.json(
      { error: `error: no booking with id ${id}.` },
      { status: 404 },
    ), startedAt);
  }

  if (code && code.toUpperCase() !== booking.code.toUpperCase()) {
    return respond(request, NextResponse.json(
      { error: "error: that code does not match this booking." },
      { status: 403 },
    ), startedAt);
  }

  try {
    await deleteBooking(id);
    return respond(request, NextResponse.json({ ok: true, id }), startedAt);
  } catch {
    return respond(request, NextResponse.json(
      { error: "error: could not delete the booking. please try again." },
      { status: 500 },
    ), startedAt);
  }
}
