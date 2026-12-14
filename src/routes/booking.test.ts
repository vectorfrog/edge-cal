/**
 * Route-level tests for the public booking surface.
 *
 * Time is frozen at Mon 2026-02-02 12:00 America/Denver (19:00Z, MST/UTC-7).
 * The seeded owner has Mon-Fri 09:00-17:00 Denver availability, so
 * Tue 2026-02-03 09:00 Denver = 2026-02-03T16:00:00.000Z is a known-valid
 * 30-minute slot on the grid.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import app from '../index';
import {
  createMockEnv,
  seedUser,
  seedEventType,
  seedRules,
  seedBooking,
  seedTokens,
  stubFetch,
  type MockEnvBundle,
  type FetchStub,
} from '../test-utils/mock-env';

const NOW = '2026-02-02T19:00:00.000Z'; // Mon 2026-02-02 12:00 Denver
const VALID_START = '2026-02-03T16:00:00.000Z'; // Tue 09:00 Denver
const VALID_START_MS = Date.parse(VALID_START);
const THIRTY_MIN_MS = 30 * 60_000;

let bundle: MockEnvBundle;
let fetchStub: FetchStub;

interface BookResponse {
  success: boolean;
  bookingId?: string;
  error?: string;
}

function validPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    username: 'demo-owner',
    event: 'meeting',
    start: VALID_START,
    name: 'Guest Person',
    email: 'guest@example.com',
    ...overrides,
  };
}

async function postBook(
  body: unknown,
  env = bundle.env
): Promise<Response> {
  return app.request(
    '/api/book',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
    env
  );
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(NOW));

  bundle = createMockEnv();
  const user = seedUser(bundle.data); // user-1 / demo-owner / America/Denver
  seedEventType(bundle.data, { user_id: user.id }); // 30-min "meeting", active
  seedRules(bundle.data, user.id); // Mon-Fri 09:00-17:00 Denver
  await seedTokens(bundle.kv, user.id); // far-future KV token, no refresh needed

  fetchStub = stubFetch();
});

afterEach(() => {
  fetchStub.restore();
  vi.useRealTimers();
});

describe('POST /api/book', () => {
  describe('happy path', () => {
    it('creates the booking, derives end from duration, and stores the Google event id', async () => {
      const res = await postBook(validPayload());

      expect(res.status).toBe(200);
      const json = (await res.json()) as BookResponse;
      expect(json.success).toBe(true);
      expect(json.bookingId).toBeDefined();

      expect(bundle.data.bookings).toHaveLength(1);
      const booking = bundle.data.bookings[0];
      expect(booking.id).toBe(json.bookingId);
      expect(booking.start_time).toBe(VALID_START_MS);
      expect(booking.end_time).toBe(VALID_START_MS + THIRTY_MIN_MS);
      expect(booking.google_event_id).toBe('gcal-event-123');
      expect(booking.status).toBe('confirmed');
      expect(booking.guest_name).toBe('Guest Person');
      expect(booking.guest_email).toBe('guest@example.com');
      expect(booking.timezone).toBe('America/Denver');

      const eventCall = fetchStub.calls.find((c) =>
        /\/calendars\/[^/]+\/events/.test(c.url)
      );
      expect(eventCall).toBeDefined();
      expect(eventCall!.url).toContain('sendUpdates=all');
    });
  });

  describe('Resend confirmation', () => {
    const calendarCall = () =>
      fetchStub.calls.find((c) => /\/calendars\/[^/]+\/events/.test(c.url))!;
    const resendCalls = () =>
      fetchStub.calls.filter((c) => c.url === 'https://api.resend.com/emails');

    function configure(domain: string | null = 'sender.test') {
      bundle.env.RESEND_API_KEY = 're_test_key';
      bundle.data.eventTypes[0].sender_domain = domain;
    }

    it('uses sendUpdates=none, no attendees, and sends via Resend when configured', async () => {
      configure();
      const res = await postBook(
        validPayload({ notes: 'Hello notes', timezone: 'America/New_York' })
      );
      expect(res.status).toBe(200);

      expect(calendarCall().url).toContain('sendUpdates=none');
      const event = JSON.parse((calendarCall().init as { body: string }).body);
      expect(event.attendees).toBeUndefined();
      expect(event.description).toContain('Guest Person');
      expect(event.description).toContain('guest@example.com');
      expect(event.description).toContain('Hello notes');

      expect(resendCalls()).toHaveLength(1);
      const sent = JSON.parse((resendCalls()[0].init as { body: string }).body);
      expect(sent.from).toBe('Demo Owner <kevin@sender.test>');
      expect(sent.to).toEqual(['guest@example.com']);
      expect(sent.text).toContain('America/New_York');
    });

    it('keeps Google invites when the event type has no sender domain', async () => {
      configure(null);
      await postBook(validPayload());
      expect(calendarCall().url).toContain('sendUpdates=all');
      expect(resendCalls()).toHaveLength(0);
    });

    it('keeps Google invites when RESEND_API_KEY is unset', async () => {
      configure();
      delete bundle.env.RESEND_API_KEY;
      await postBook(validPayload());
      expect(calendarCall().url).toContain('sendUpdates=all');
      const event = JSON.parse((calendarCall().init as { body: string }).body);
      expect(event.attendees).toHaveLength(1);
      expect(resendCalls()).toHaveLength(0);
    });

    it('ignores any sender hint from the request', async () => {
      configure();
      await postBook(validPayload({ sender_domain: 'evil.test', senderDomain: 'evil.test' }));
      const sent = JSON.parse((resendCalls()[0].init as { body: string }).body);
      expect(sent.from).toContain('@sender.test');
    });

    it('still returns success and logs when Resend fails', async () => {
      fetchStub.restore();
      fetchStub = stubFetch({ failResend: true });
      configure();
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const res = await postBook(validPayload());
      expect(res.status).toBe(200);
      expect(((await res.json()) as BookResponse).success).toBe(true);
      expect(bundle.data.bookings).toHaveLength(1);

      const logged = errorSpy.mock.calls
        .map((c) => String(c[0]))
        .find((m) => m.includes('confirmation_email_failed'));
      expect(logged).toBeDefined();
      const parsed = JSON.parse(logged!);
      expect(parsed.bookingId).toBe(bundle.data.bookings[0].id);
      expect(parsed.error).toContain('500');
      errorSpy.mockRestore();
    });
  });

  describe('400 validation failures', () => {
    it('rejects a missing name', async () => {
      const payload = validPayload();
      delete payload.name;
      const res = await postBook(payload);
      expect(res.status).toBe(400);
      expect(((await res.json()) as BookResponse).success).toBe(false);
      expect(bundle.data.bookings).toHaveLength(0);
    });

    it('rejects a name longer than 200 characters', async () => {
      const res = await postBook(validPayload({ name: 'a'.repeat(201) }));
      expect(res.status).toBe(400);
    });

    it('rejects a malformed email', async () => {
      const res = await postBook(validPayload({ email: 'not-an-email' }));
      expect(res.status).toBe(400);
    });

    it('rejects an email longer than 254 characters', async () => {
      const res = await postBook(
        validPayload({ email: `${'a'.repeat(250)}@ex.com` })
      );
      expect(res.status).toBe(400);
    });

    it('rejects notes longer than 2000 characters', async () => {
      const res = await postBook(validPayload({ notes: 'n'.repeat(2001) }));
      expect(res.status).toBe(400);
    });

    it('rejects a missing start', async () => {
      const payload = validPayload();
      delete payload.start;
      const res = await postBook(payload);
      expect(res.status).toBe(400);
    });

    it('rejects a garbage start ("not-a-date")', async () => {
      const res = await postBook(validPayload({ start: 'not-a-date' }));
      expect(res.status).toBe(400);
    });

    it('rejects a non-JSON body', async () => {
      const res = await app.request(
        '/api/book',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: 'this is {{ not json',
        },
        bundle.env
      );
      expect(res.status).toBe(400);
      expect(((await res.json()) as BookResponse).error).toBe('Invalid JSON body');
    });
  });

  describe('404 lookups', () => {
    it('404s for an unknown username', async () => {
      const res = await postBook(validPayload({ username: 'ghost' }));
      expect(res.status).toBe(404);
      expect(((await res.json()) as BookResponse).error).toBe('User not found');
    });

    it('404s for an unknown event slug', async () => {
      const res = await postBook(validPayload({ event: 'nope' }));
      expect(res.status).toBe(404);
      expect(((await res.json()) as BookResponse).error).toBe('Event type not found');
    });

    it('404s for an inactive event type', async () => {
      seedEventType(bundle.data, {
        id: 'et-inactive',
        user_id: 'user-1',
        slug: 'retired',
        is_active: 0,
      });
      const res = await postBook(validPayload({ event: 'retired' }));
      expect(res.status).toBe(404);
    });
  });

  describe('503 when calendar not connected', () => {
    it('503s with no KV token and no refresh token row', async () => {
      const bare = createMockEnv();
      const user = seedUser(bare.data);
      seedEventType(bare.data, { user_id: user.id });
      seedRules(bare.data, user.id);
      // No seedTokens, no calendarConnections row.

      const res = await postBook(validPayload(), bare.env);
      expect(res.status).toBe(503);
      expect(((await res.json()) as BookResponse).error).toBe('Calendar not connected');
    });
  });

  describe('409 slot rejections', () => {
    it('rejects a start not on the 30-minute slot grid (09:07)', async () => {
      const res = await postBook(
        validPayload({ start: '2026-02-03T16:07:00.000Z' })
      );
      expect(res.status).toBe(409);
      expect(bundle.data.bookings).toHaveLength(0);
    });

    it('rejects a start inside a freeBusy busy block', async () => {
      fetchStub.restore();
      fetchStub = stubFetch({
        busy: [{ start: '2026-02-03T16:00:00Z', end: '2026-02-03T17:00:00Z' }],
      });

      const res = await postBook(validPayload());
      expect(res.status).toBe(409);
    });

    it('rejects a start in the past', async () => {
      // Mon 2026-02-02 09:00 Denver = 16:00Z, three hours before frozen now.
      const res = await postBook(
        validPayload({ start: '2026-02-02T16:00:00.000Z' })
      );
      expect(res.status).toBe(409);
    });

    it('accepts a slot that started minutes ago (submit-lag grace)', async () => {
      // Guest loaded the page before 12:00, submits at 12:05 for the 12:00
      // Denver slot (19:00Z) — within BOOKING_PAST_GRACE_MS, must not 409.
      vi.setSystemTime(new Date('2026-02-02T19:05:00.000Z'));
      const res = await postBook(
        validPayload({ start: '2026-02-02T19:00:00.000Z' })
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as BookResponse;
      expect(body.success).toBe(true);
    });

    it('still rejects a slot started beyond the grace window', async () => {
      // 11:30 Denver slot (18:30Z) submitted at 12:05 — 35 minutes late.
      vi.setSystemTime(new Date('2026-02-02T19:05:00.000Z'));
      const res = await postBook(
        validPayload({ start: '2026-02-02T18:30:00.000Z' })
      );
      expect(res.status).toBe(409);
    });

    it('rejects a start beyond days_forward_limit', async () => {
      // Day window is today + 14 days (through Sun 2026-02-15); Mon 2026-02-16
      // 09:00 Denver is one day past the limit.
      const res = await postBook(
        validPayload({ start: '2026-02-16T16:00:00.000Z' })
      );
      expect(res.status).toBe(409);
    });

    it('rejects a second booking at an already-booked time', async () => {
      seedBooking(bundle.data, {
        start_time: VALID_START_MS,
        end_time: VALID_START_MS + THIRTY_MIN_MS,
        status: 'confirmed',
      });

      const res = await postBook(validPayload());
      expect(res.status).toBe(409);
      expect(bundle.data.bookings).toHaveLength(1); // only the seeded one
    });
  });

  describe('client-supplied end is ignored', () => {
    it('stores end = start + duration even when the client sends an absurd end', async () => {
      const res = await postBook(
        validPayload({ end: '2099-12-31T23:59:59.000Z' })
      );

      expect(res.status).toBe(200);
      expect(bundle.data.bookings[0].end_time).toBe(
        VALID_START_MS + THIRTY_MIN_MS
      );
    });
  });

  describe('Google event creation failure', () => {
    it('still books with google_event_id null when the events insert 500s', async () => {
      fetchStub.restore();
      fetchStub = stubFetch({ failEventCreate: true });

      const res = await postBook(validPayload());
      expect(res.status).toBe(200);
      const json = (await res.json()) as BookResponse;
      expect(json.success).toBe(true);

      expect(bundle.data.bookings).toHaveLength(1);
      expect(bundle.data.bookings[0].google_event_id).toBeNull();
    });
  });
});

describe('XSS regressions', () => {
  it('GET /booking/confirmed with a script-tag id renders no raw script', async () => {
    const res = await app.request(
      `/booking/confirmed?id=${encodeURIComponent('<script>alert(1)</script>')}`,
      {},
      bundle.env
    );

    expect(res.status).toBe(404);
    const body = await res.text();
    expect(body).not.toContain('<script>alert');
  });

  it('GET /booking/confirmed with a valid UUID renders it (escaped path is a no-op for UUIDs)', async () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    const res = await app.request(`/booking/confirmed?id=${id}`, {}, bundle.env);

    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain(id);
  });

  it('GET /book/<script>/x 404 page escapes the injected username', async () => {
    const res = await app.request(
      `/book/${encodeURIComponent('<script>')}/x`,
      {},
      bundle.env
    );

    expect(res.status).toBe(404);
    const body = await res.text();
    expect(body).not.toContain('<script>');
    expect(body).toContain('&lt;script&gt;');
  });
});

describe('theme parameters', () => {
  const BAD_VALUES = [
    'red',
    '#ff0000',
    'fff',
    'ff6b6b;}body{display:none',
    '</style><script>alert(1)</script>',
  ];
  const UUID = '123e4567-e89b-42d3-a456-426614174000';

  async function getBook(query = ''): Promise<Response> {
    return app.request(`/book/demo-owner/meeting${query}`, {}, bundle.env);
  }

  it('renders validated overrides after the default :root block', async () => {
    const res = await getBook('?accent=FF6B6B&bg=f6f3ec&text=0b1f33');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('--color-accent: #ff6b6b;');
    expect(body).toContain('--color-accent-text: #000000;');
    expect(body).toContain('--color-background: #f6f3ec;');
    expect(body).toContain('--color-text: #0b1f33;');
    expect(body.lastIndexOf('--color-accent: #ff6b6b;')).toBeGreaterThan(
      body.indexOf('--color-accent: #10b981;')
    );
  });

  it('adds no override block without theme parameters', async () => {
    const body = await (await getBook()).text();
    expect(body.match(/:root\s*{/g)).toHaveLength(1);
    expect(body).not.toContain("+ \"&");
  });

  it('ignores unknown keys', async () => {
    const body = await (await getBook('?color=ff6b6b&foo=bar')).text();
    expect(body).not.toContain('ff6b6b');
  });

  it.each(BAD_VALUES)('drops bad value %j and never echoes it', async (bad) => {
    const keys = ['accent', 'accent_text', 'bg', 'surface', 'text', 'muted'];
    const query = keys.map((k) => `${k}=${encodeURIComponent(bad)}`).join('&');
    const res = await getBook(`?${query}`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain('display:none');
    expect(body).not.toContain('<script>alert(1)');
    expect(body).not.toContain('#ff0000');
    expect(body.match(/:root\s*{/g)).toHaveLength(1);
  });

  it('keeps a good value and drops a bad one in the same URL', async () => {
    const body = await (await getBook('?accent=ff6b6b&bg=red')).text();
    expect(body).toContain('--color-accent: #ff6b6b;');
    expect(body).not.toContain('--color-background: #red');
  });

  it('puts only validated values in the redirect', async () => {
    const q = `?accent=ff6b6b&bg=${encodeURIComponent('ff6b6b;}body{display:none')}&surface=FFFFFF`;
    const body = await (await getBook(q)).text();
    expect(body).toContain(
      "'/booking/confirmed?id=' + result.bookingId + \"&accent=ff6b6b&surface=ffffff\";"
    );
    expect(body).not.toContain('display:none');
  });

  it('themes the confirmation page', async () => {
    const res = await app.request(
      `/booking/confirmed?id=${UUID}&accent=ff6b6b&bg=f6f3ec&surface=ffffff&text=0b1f33`,
      {},
      bundle.env
    );
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('--color-accent: #ff6b6b;');
    expect(body).toContain('--color-background: #f6f3ec;');
    expect(body).toContain('--color-box-bg: var(--color-surface);');
  });

  it.each(BAD_VALUES)('confirmation drops bad value %j', async (bad) => {
    const res = await app.request(
      `/booking/confirmed?id=${UUID}&accent=${encodeURIComponent(bad)}&text=${encodeURIComponent(bad)}`,
      {},
      bundle.env
    );
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain('display:none');
    expect(body).not.toContain('<script>alert(1)');
    expect(body).not.toContain('#ff0000');
    expect(body).not.toContain('--color-accent:');
  });
});

describe('weekends parameter', () => {
  async function getBook(query = ''): Promise<string> {
    const res = await app.request(`/book/demo-owner/meeting${query}`, {}, bundle.env);
    expect(res.status).toBe(200);
    return res.text();
  }

  it('keeps weekends by default and for any value other than 0', async () => {
    for (const query of ['', '?weekends=1', '?weekends=false', '?weekends=0%3B%7D']) {
      expect(await getBook(query)).toContain('const HIDE_WEEKENDS = false;');
    }
  });

  it('hides weekends for weekends=0, with or without a theme', async () => {
    expect(await getBook('?weekends=0')).toContain('const HIDE_WEEKENDS = true;');
    const themed = await getBook('?accent=ff6b6b&weekends=0');
    expect(themed).toContain('const HIDE_WEEKENDS = true;');
    expect(themed).toContain('--color-accent: #ff6b6b;');
  });
});
