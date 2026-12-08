import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  sendConfirmationEmail,
  buildEmailBodies,
  isValidTimezone,
  type ConfirmationInput,
} from './email';
import type { Env } from './types';

const env = { SENDER_LOCAL_PART: 'kevin', RESEND_API_KEY: 're_test_key' } as Env;

const input: ConfirmationInput = {
  bookingId: 'b-1',
  senderDomain: 'sender.test',
  senderName: 'Demo Owner',
  eventTypeName: '30 Minute Meeting',
  startMs: Date.parse('2026-02-03T16:00:00.000Z'),
  endMs: Date.parse('2026-02-03T16:30:00.000Z'),
  durationMinutes: 30,
  guestName: 'Guest Person',
  guestEmail: 'guest@guest.test',
  guestNotes: 'Talk about SEO',
  ownerTimezone: 'America/Denver',
  guestTimezone: 'America/New_York',
};

afterEach(() => vi.unstubAllGlobals());

describe('sendConfirmationEmail', () => {
  it('posts the expected payload to Resend', async () => {
    const fetchMock = vi.fn(async () => new Response('{"id":"x"}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await sendConfirmationEmail(env, input);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_test_key');
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe('Demo Owner <kevin@sender.test>');
    expect(body.to).toEqual(['guest@guest.test']);
    expect(body.reply_to).toBe('kevin@sender.test');
    expect(body.subject).toContain('30 Minute Meeting');
    expect(body.html).toContain('Talk about SEO');
    expect(body.text).toContain('Talk about SEO');
    expect(body.attachments).toHaveLength(1);
    expect(body.attachments[0].filename).toBe('invite.ics');
    expect(body.attachments[0].content_type).toBe(
      'text/calendar; method=REQUEST; charset=UTF-8'
    );
    const ics = atob(body.attachments[0].content);
    expect(ics).toContain('UID:b-1@sender.test');
    expect(ics).toContain('METHOD:REQUEST');
  });

  it('throws with status and body when Resend fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('domain not verified', { status: 403 })));
    await expect(sendConfirmationEmail(env, input)).rejects.toThrow(/403.*domain not verified/);
  });

  it('strips header-breaking characters from the display name', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await sendConfirmationEmail(env, { ...input, senderName: 'Evil <x@y.z>\r\nBcc: a@b.c' });
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.from).not.toMatch(/[\r\n]/);
    expect(body.from.endsWith('<kevin@sender.test>')).toBe(true);
  });
});

describe('buildEmailBodies', () => {
  it('shows both guest and owner time zones', () => {
    const { html, text } = buildEmailBodies(input);
    expect(text).toContain('America/New_York');
    expect(text).toContain('America/Denver');
    expect(text).toContain('11:00 AM');
    expect(text).toContain('9:00 AM');
    expect(html).toContain('America/New_York');
  });

  it('shows only the owner zone when the guest zone is missing or invalid', () => {
    for (const guestTimezone of [null, 'Not/AZone']) {
      const { text } = buildEmailBodies({ ...input, guestTimezone });
      expect(text).toContain('America/Denver');
      expect(text).not.toContain('New_York');
    }
  });

  it('escapes guest values in HTML but not in plain text', () => {
    const { html, text } = buildEmailBodies({
      ...input,
      guestName: '<script>alert(1)</script>',
      guestNotes: '<img src=x onerror=1> & "q"',
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp;');
    expect(text).toContain('<img src=x onerror=1>');
  });
});

describe('isValidTimezone', () => {
  it('accepts IANA names and rejects junk', () => {
    expect(isValidTimezone('Europe/Paris')).toBe(true);
    expect(isValidTimezone('Nope/Zone')).toBe(false);
    expect(isValidTimezone(42)).toBe(false);
    expect(isValidTimezone('')).toBe(false);
  });
});
