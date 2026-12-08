/**
 * Booking confirmation email through Resend, with an .ics attachment.
 */

import type { Env } from './types';
import { escapeHtml } from './html';
import { buildIcs } from './ics';

const RESEND_URL = 'https://api.resend.com/emails';

export interface ConfirmationInput {
  bookingId: string;
  senderDomain: string;
  /** Display name for the From header. */
  senderName: string;
  eventTypeName: string;
  startMs: number;
  endMs: number;
  durationMinutes: number;
  guestName: string;
  guestEmail: string;
  guestNotes: string | null;
  ownerTimezone: string;
  /** Validated IANA zone from the guest browser, if any. */
  guestTimezone?: string | null;
}

/** True if the runtime knows this IANA zone name. */
export function isValidTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Header values must not carry line breaks or angle brackets. */
function headerSafe(value: string): string {
  return value.replace(/[\r\n<>"]/g, ' ').trim();
}

function formatInZone(startMs: number, endMs: number, tz: string): string {
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(startMs);
  const time = (ms: number, withZone: boolean) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit',
      ...(withZone ? { timeZoneName: 'short' as const } : {}),
    }).format(ms);
  return `${date}, ${time(startMs, false)} to ${time(endMs, true)} (${tz})`;
}

/** Times to show: the guest zone first when known, then the owner zone. */
export function timeLines(input: ConfirmationInput): string[] {
  const zones: string[] = [];
  if (input.guestTimezone && isValidTimezone(input.guestTimezone)) {
    zones.push(input.guestTimezone);
  }
  if (!zones.includes(input.ownerTimezone)) zones.push(input.ownerTimezone);
  return zones.map((tz) => formatInZone(input.startMs, input.endMs, tz));
}

export function buildEmailBodies(input: ConfirmationInput): {
  html: string;
  text: string;
} {
  const times = timeLines(input);
  const text = [
    `Hi ${input.guestName},`,
    '',
    `Your ${input.eventTypeName} with ${input.senderName} is confirmed.`,
    '',
    ...times.map((t) => `When: ${t}`),
    `Duration: ${input.durationMinutes} minutes`,
    ...(input.guestNotes ? ['', `Your notes: ${input.guestNotes}`] : []),
    '',
    'A calendar invite is attached. Reply to this email if you need to change the time.',
  ].join('\n');

  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#71717a;vertical-align:top;">${label}</td>` +
    `<td style="padding:6px 0;color:#18181b;">${value}</td></tr>`;
  const html = `<!DOCTYPE html>
<html><body style="margin:0;padding:24px;background:#fafaf9;font-family:Helvetica,Arial,sans-serif;">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;">
<h1 style="margin:0 0 16px;font-size:22px;color:#18181b;">Your booking is confirmed</h1>
<p style="margin:0 0 20px;color:#18181b;line-height:1.5;">Hi ${escapeHtml(input.guestName)}, your ${escapeHtml(input.eventTypeName)} with ${escapeHtml(input.senderName)} is confirmed.</p>
<table style="border-collapse:collapse;font-size:15px;line-height:1.5;">
${times.map((t) => row('When', escapeHtml(t))).join('\n')}
${row('Duration', `${escapeHtml(input.durationMinutes)} minutes`)}
${input.guestNotes ? row('Your notes', escapeHtml(input.guestNotes).replace(/\n/g, '<br>')) : ''}
</table>
<p style="margin:24px 0 0;color:#71717a;font-size:14px;line-height:1.5;">A calendar invite is attached. Reply to this email if you need to change the time.</p>
</div></body></html>`;
  return { html, text };
}

/** Base64 for UTF-8 text. btoa alone only accepts Latin-1. */
function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/** Send the confirmation. Throws on any non-2xx so the caller can log it. */
export async function sendConfirmationEmail(
  env: Env,
  input: ConfirmationInput
): Promise<void> {
  const fromAddress = `${env.SENDER_LOCAL_PART}@${input.senderDomain}`;
  const fromName = headerSafe(input.senderName) || fromAddress;
  const { html, text } = buildEmailBodies(input);

  const ics = buildIcs({
    bookingId: input.bookingId,
    senderDomain: input.senderDomain,
    startMs: input.startMs,
    endMs: input.endMs,
    summary: `${input.eventTypeName} with ${input.guestName}`,
    description: input.guestNotes ?? '',
    organizerName: fromName,
    organizerEmail: fromAddress,
    guestName: input.guestName,
    guestEmail: input.guestEmail,
  });

  const res = await fetch(RESEND_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `${fromName} <${fromAddress}>`,
      to: [input.guestEmail],
      subject: `Confirmed: ${input.eventTypeName} with ${fromName}`,
      html,
      text,
      reply_to: fromAddress,
      attachments: [
        {
          filename: 'invite.ics',
          content: base64Utf8(ics),
          content_type: 'text/calendar; method=REQUEST; charset=UTF-8',
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend API failed: ${res.status} ${body}`);
  }
}
