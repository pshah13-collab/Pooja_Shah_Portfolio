import { HOST_TIME_ZONE } from "@/lib/slots";

const RESEND_ENDPOINT = "https://api.resend.com/emails";

const slotFmt = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
  timeZone: HOST_TIME_ZONE,
});

export type BookingEmail = {
  code: string;
  topic: string;
  slot: string;
  status: string;
  link?: string | null;
};

/** Sends via the Resend HTTP API. Returns false (never throws) when no key
 * is configured or delivery fails — a booking must never be lost because
 * its email bounced. */
async function sendEmail(
  to: string,
  subject: string,
  html: string,
): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn(
      "[email] RESEND_API_KEY is not set — skipping email (set it in .env.local / Vercel).",
    );
    return false;
  }
  const from = process.env.EMAIL_FROM ?? "onboarding@resend.dev";
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn(`[email] resend rejected (${response.status}): ${detail}`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[email] send failed:", error);
    return false;
  }
}

function bookingRows(bookings: BookingEmail[]): string {
  return bookings
    .map(
      (booking) => `
        <tr>
          <td style="padding:8px 0;font-family:monospace;font-size:18px;color:#7dd3fc;">${booking.code}</td>
          <td style="padding:8px 0;color:#e2e8f0;">${slotFmt.format(new Date(booking.slot))} PT</td>
          <td style="padding:8px 0;color:#e2e8f0;">${booking.topic}</td>
          <td style="padding:8px 0;color:#94a3b8;">${booking.status}</td>
        </tr>`,
    )
    .join("");
}

export async function sendBookingConfirmation(
  to: string,
  name: string,
  booking: BookingEmail,
): Promise<boolean> {
  const manageNote = booking.link
    ? `<p style="color:#e2e8f0;">join the call: <a href="${booking.link}" style="color:#7dd3fc;">${booking.link}</a></p>`
    : `<p style="color:#94a3b8;">once the host confirms, your call link appears on the /meet page — manage or cancel anytime there with this code.</p>`;
  return sendEmail(
    to,
    `your coffee chat is booked — code ${booking.code}`,
    `<div style="font-family:system-ui,sans-serif;max-width:520px;">
      <p style="color:#e2e8f0;">hi ${name},</p>
      <p style="color:#e2e8f0;">your 15-minute coffee chat with Pooja Shah is requested for
        <strong style="color:#7dd3fc;">${slotFmt.format(new Date(booking.slot))} PT</strong>.</p>
      <p style="color:#e2e8f0;">your booking code — you need it to reschedule or cancel:</p>
      <p style="font-family:monospace;font-size:28px;letter-spacing:6px;color:#7dd3fc;">${booking.code}</p>
      ${manageNote}
      <p style="color:#94a3b8;">topic: ${booking.topic}</p>
    </div>`,
  );
}

export async function sendCodeReminder(
  to: string,
  bookings: BookingEmail[],
): Promise<boolean> {
  return sendEmail(
    to,
    "your coffee chat booking codes",
    `<div style="font-family:system-ui,sans-serif;max-width:520px;">
      <p style="color:#e2e8f0;">here are your coffee chat bookings with Pooja Shah —
        each code lets you reschedule or cancel from the /meet page:</p>
      <table style="border-collapse:collapse;width:100%;">
        <tr style="text-align:left;color:#64748b;font-size:12px;">
          <th style="padding:4px 0;">code</th><th style="padding:4px 0;">when</th>
          <th style="padding:4px 0;">topic</th><th style="padding:4px 0;">status</th>
        </tr>
        ${bookingRows(bookings)}
      </table>
    </div>`,
  );
}
