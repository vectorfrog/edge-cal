import { describe, it, expect } from 'vitest';
import { buildIcs, escapeIcsText, foldLine, formatIcsUtc } from './ics';

const base = {
  bookingId: 'b-123',
  senderDomain: 'sender.test',
  startMs: Date.parse('2026-02-03T16:00:00.000Z'),
  endMs: Date.parse('2026-02-03T16:30:00.000Z'),
  summary: 'Call with Guest',
  description: 'Notes',
  organizerName: 'Owner Name',
  organizerEmail: 'kevin@sender.test',
  guestName: 'Guest Person',
  guestEmail: 'guest@guest.test',
  nowMs: Date.parse('2026-02-02T19:00:00.000Z'),
};

describe('escapeIcsText', () => {
  it('escapes backslash, semicolon, comma and newlines', () => {
    expect(escapeIcsText('a\\b;c,d\ne\r\nf')).toBe('a\\\\b\;c\\,d\\ne\\nf');
  });
});

describe('formatIcsUtc', () => {
  it('formats as YYYYMMDDTHHMMSSZ', () => {
    expect(formatIcsUtc(Date.parse('2026-02-03T16:00:00.000Z'))).toBe('20260203T160000Z');
  });
});

describe('foldLine', () => {
  it('leaves short lines alone', () => {
    expect(foldLine('SUMMARY:short')).toBe('SUMMARY:short');
  });

  it('folds at 75 octets with CRLF plus space', () => {
    const folded = foldLine('X:' + 'a'.repeat(200));
    const lines = folded.split('\r\n');
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(lines.slice(1).every((l) => l.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe('X:' + 'a'.repeat(200));
  });

  it('counts octets and never splits a multi-byte character', () => {
    const value = 'X:' + 'é'.repeat(100);
    const folded = foldLine(value);
    for (const l of folded.split('\r\n')) {
      expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, '')).toBe(value);
  });
});

describe('buildIcs', () => {
  const ics = buildIcs(base);

  it('uses CRLF line endings only', () => {
    expect(ics.endsWith('\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('contains the required properties in UTC', () => {
    expect(ics).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0');
    expect(ics).toContain('METHOD:REQUEST');
    expect(ics).toContain('UID:b-123@sender.test');
    expect(ics).toContain('DTSTAMP:20260202T190000Z');
    expect(ics).toContain('DTSTART:20260203T160000Z');
    expect(ics).toContain('DTEND:20260203T163000Z');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('SUMMARY:Call with Guest');
    expect(ics).toContain('ORGANIZER;CN="Owner Name":mailto:kevin@sender.test');
    // The ATTENDEE line is long enough to fold, so unfold before matching.
    expect(ics.replace(/\r\n /g, '')).toContain('mailto:guest@guest.test');
  });

  it('escapes text values and folds long description lines', () => {
    const out = buildIcs({ ...base, summary: 'a, b; c', description: 'x\ny ' + 'z'.repeat(150) });
    expect(out).toContain('SUMMARY:a\\, b\; c');
    expect(out).toContain('DESCRIPTION:x\\ny ');
    for (const l of out.split('\r\n')) {
      expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    }
  });
});
