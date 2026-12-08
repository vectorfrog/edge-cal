/**
 * Minimal RFC 5545 iCalendar builder for one booking invite.
 */

export interface IcsInput {
  bookingId: string;
  senderDomain: string;
  startMs: number;
  endMs: number;
  summary: string;
  description: string;
  organizerName: string;
  organizerEmail: string;
  guestName: string;
  guestEmail: string;
  /** Injected so tests get stable output. */
  nowMs?: number;
}

/** Escape a TEXT value (RFC 5545 section 3.3.11). Backslash goes first. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** Quote a parameter value such as CN. Quotes cannot appear inside, so drop them. */
function paramValue(value: string): string {
  return `"${value.replace(/["\r\n]/g, ' ')}"`;
}

/** Format epoch ms as UTC basic format, YYYYMMDDTHHMMSSZ. */
export function formatIcsUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Fold a content line at 75 octets (not characters). Continuation lines start
 * with one space, which counts toward their 75 octets. Never splits a UTF-8
 * character, because some clients reject broken sequences.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = '';
      currentBytes = 0;
      limit = 74; // the leading space of the next line uses one octet
    }
    current += char;
    currentBytes += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

export function buildIcs(input: IcsInput): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Edge-Cal//Booking//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${input.bookingId}@${input.senderDomain}`,
    `DTSTAMP:${formatIcsUtc(input.nowMs ?? Date.now())}`,
    `DTSTART:${formatIcsUtc(input.startMs)}`,
    `DTEND:${formatIcsUtc(input.endMs)}`,
    `SUMMARY:${escapeIcsText(input.summary)}`,
    `DESCRIPTION:${escapeIcsText(input.description)}`,
    `ORGANIZER;CN=${paramValue(input.organizerName)}:mailto:${input.organizerEmail}`,
    `ATTENDEE;CN=${paramValue(input.guestName)};ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED:mailto:${input.guestEmail}`,
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
