/**
 * Test utilities: typed mock Env for route-level tests.
 *
 * - MockKV: in-memory Map-backed subset of KVNamespace (get/put/delete).
 * - MockD1: pattern-matches the known query strings from src/db.ts (plus the
 *   two inline uniqueness checks in src/routes/admin-event-types.ts) and backs
 *   them with plain arrays. It deliberately throws on any unrecognized SQL so
 *   new queries force test updates.
 * - Seed factories for users / event types / availability rules / bookings.
 * - stubFetch: intercepts global fetch for the Google API calls the routes
 *   make (freeBusy, token refresh, event insert); anything else throws.
 */

import type { D1Database, KVNamespace } from '@cloudflare/workers-types';
import type { Env } from '../types';
import type { User, EventType, AvailabilityRule, Booking } from '../db';

type Row = Record<string, unknown>;

// ---------------------------------------------------------------------------
// In-memory data store
// ---------------------------------------------------------------------------

export interface MockData {
  users: User[];
  eventTypes: EventType[];
  availabilityRules: AvailabilityRule[];
  bookings: Booking[];
  calendarConnections: Array<{ user_id: string; refresh_token: string }>;
}

// ---------------------------------------------------------------------------
// KV mock
// ---------------------------------------------------------------------------

export class MockKV {
  store = new Map<string, string>();

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async put(
    key: string,
    value: string,
    _options?: { expirationTtl?: number }
  ): Promise<void> {
    this.store.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

// ---------------------------------------------------------------------------
// D1 mock
// ---------------------------------------------------------------------------

interface MockStatement {
  bind: (...params: unknown[]) => MockStatement;
  first: <T = Row>() => Promise<T | null>;
  all: <T = Row>() => Promise<{ results: T[]; success: true; meta: Row }>;
  run: () => Promise<{ success: true; meta: Row }>;
}

export class MockD1 {
  private failures: Array<{ pattern: string; message: string }> = [];

  constructor(private data: MockData) {}

  /** Make any query whose normalized SQL contains `pattern` throw. */
  failOn(pattern: string, message = 'mock db failure'): void {
    this.failures.push({ pattern, message });
  }

  prepare(sql: string): MockStatement {
    return this.makeStatement(sql, []);
  }

  async batch(
    statements: Array<{ run: () => Promise<unknown> }>
  ): Promise<unknown[]> {
    const results: unknown[] = [];
    for (const statement of statements) {
      results.push(await statement.run());
    }
    return results;
  }

  private makeStatement(sql: string, params: unknown[]): MockStatement {
    const exec = (): Row[] => this.exec(sql, params);
    return {
      bind: (...p: unknown[]) => this.makeStatement(sql, p),
      first: async <T = Row>() => ((exec()[0] as T | undefined) ?? null),
      all: async <T = Row>() => ({
        results: exec() as T[],
        success: true as const,
        meta: {},
      }),
      run: async () => {
        const rows = exec();
        // Mirror D1's meta.changes for mutating statements
        return { success: true as const, meta: { changes: rows.length } };
      },
    };
  }

  private exec(rawSql: string, params: unknown[]): Row[] {
    const sql = rawSql.replace(/\s+/g, ' ').trim();
    for (const failure of this.failures) {
      if (sql.includes(failure.pattern)) {
        throw new Error(failure.message);
      }
    }

    const d = this.data;

    // --- users ---
    if (sql === 'SELECT * FROM users WHERE username = ?') {
      return d.users.filter((u) => u.username === params[0]) as unknown as Row[];
    }
    if (sql === 'SELECT * FROM users WHERE email = ?') {
      return d.users.filter((u) => u.email === params[0]) as unknown as Row[];
    }
    if (sql === 'SELECT * FROM users WHERE id = ?') {
      return d.users.filter((u) => u.id === params[0]) as unknown as Row[];
    }

    // --- event types ---
    if (
      sql ===
      'SELECT * FROM event_types WHERE user_id = ? AND slug = ? AND is_active = 1'
    ) {
      return d.eventTypes.filter(
        (e) => e.user_id === params[0] && e.slug === params[1] && e.is_active === 1
      ) as unknown as Row[];
    }
    if (sql === 'SELECT * FROM event_types WHERE user_id = ? ORDER BY created_at') {
      return [...d.eventTypes.filter((e) => e.user_id === params[0])].sort(
        (a, b) => a.created_at - b.created_at
      ) as unknown as Row[];
    }
    if (sql === 'SELECT * FROM event_types WHERE id = ? AND user_id = ?') {
      return d.eventTypes.filter(
        (e) => e.id === params[0] && e.user_id === params[1]
      ) as unknown as Row[];
    }
    if (sql === 'SELECT * FROM event_types WHERE id = ?') {
      return d.eventTypes.filter((e) => e.id === params[0]) as unknown as Row[];
    }
    if (sql === 'SELECT id FROM event_types WHERE user_id = ? AND slug = ?') {
      return d.eventTypes
        .filter((e) => e.user_id === params[0] && e.slug === params[1])
        .map((e) => ({ id: e.id }));
    }
    if (
      sql === 'SELECT id FROM event_types WHERE user_id = ? AND slug = ? AND id != ?'
    ) {
      return d.eventTypes
        .filter(
          (e) =>
            e.user_id === params[0] && e.slug === params[1] && e.id !== params[2]
        )
        .map((e) => ({ id: e.id }));
    }
    if (sql.startsWith('INSERT INTO event_types')) {
      // Columns: id, user_id, name, slug, description, duration_minutes,
      // days_forward_limit, max_days_per_week, max_slots_per_day,
      // sender_domain, is_active (literal 1), created_at, updated_at
      const [
        id,
        user_id,
        name,
        slug,
        description,
        duration_minutes,
        days_forward_limit,
        max_days_per_week,
        max_slots_per_day,
        sender_domain,
        created_at,
        updated_at,
      ] = params;
      d.eventTypes.push({
        id,
        user_id,
        name,
        slug,
        description,
        duration_minutes,
        days_forward_limit,
        max_days_per_week,
        max_slots_per_day,
        sender_domain,
        is_active: 1,
        created_at,
        updated_at,
      } as EventType);
      return [];
    }
    if (sql.startsWith('UPDATE event_types SET ')) {
      const match = sql.match(
        /^UPDATE event_types SET (.+) WHERE id = \? AND user_id = \?$/
      );
      if (!match) {
        throw new Error(`MockD1: unrecognized UPDATE shape: ${sql}`);
      }
      const columns = match[1].split(', ').map((part) => part.split(' = ')[0]);
      const id = params[columns.length];
      const userId = params[columns.length + 1];
      const row = d.eventTypes.find((e) => e.id === id && e.user_id === userId);
      if (row) {
        columns.forEach((column, i) => {
          (row as unknown as Row)[column] = params[i];
        });
        return [row as unknown as Row];
      }
      return [];
    }

    if (sql === 'DELETE FROM event_types WHERE id = ? AND user_id = ?') {
      const [id, userId] = params;
      const idx = d.eventTypes.findIndex((e) => e.id === id && e.user_id === userId);
      if (idx === -1) return [];
      const [removed] = d.eventTypes.splice(idx, 1);
      // Mirror ON DELETE CASCADE on bookings.event_type_id
      const keep = d.bookings.filter((b) => b.event_type_id !== removed.id);
      d.bookings.length = 0;
      d.bookings.push(...keep);
      return [removed as unknown as Row];
    }

    // --- bookings ---
    if (
      sql ===
      "SELECT 1 FROM bookings WHERE user_id = ? AND status = 'confirmed' AND start_time < ? AND end_time > ? LIMIT 1"
    ) {
      const [userId, endTime, startTime] = params as [string, number, number];
      const hit = d.bookings.find(
        (b) =>
          b.user_id === userId &&
          b.status === 'confirmed' &&
          b.start_time < endTime &&
          b.end_time > startTime
      );
      return hit ? [{ '1': 1 }] : [];
    }
    if (
      sql ===
      'UPDATE bookings SET google_event_id = ?, updated_at = ? WHERE id = ?'
    ) {
      const [googleEventId, updatedAt, id] = params as [string, number, string];
      const row = d.bookings.find((b) => b.id === id);
      if (row) {
        row.google_event_id = googleEventId;
        row.updated_at = updatedAt;
        return [row as unknown as Row];
      }
      return [];
    }
    if (sql.startsWith('INSERT INTO bookings')) {
      // Columns: id, user_id, event_type_id, guest_name, guest_email,
      // guest_notes, start_time, end_time, timezone, status, google_event_id
      const [
        id,
        user_id,
        event_type_id,
        guest_name,
        guest_email,
        guest_notes,
        start_time,
        end_time,
        timezone,
        status,
        google_event_id,
      ] = params;
      const now = Date.now();
      d.bookings.push({
        id,
        user_id,
        event_type_id,
        guest_name,
        guest_email,
        guest_notes,
        start_time,
        end_time,
        timezone,
        status,
        google_event_id,
        cancellation_reason: null,
        cancelled_at: null,
        created_at: now,
        updated_at: now,
      } as Booking);
      return [];
    }
    if (sql === 'SELECT * FROM bookings WHERE id = ?') {
      return d.bookings.filter((b) => b.id === params[0]) as unknown as Row[];
    }

    // --- availability rules ---
    if (
      sql ===
      'SELECT * FROM availability_rules WHERE user_id = ? ORDER BY day_of_week, start_time'
    ) {
      return [...d.availabilityRules.filter((r) => r.user_id === params[0])].sort(
        (a, b) =>
          a.day_of_week - b.day_of_week ||
          a.start_time.localeCompare(b.start_time)
      ) as unknown as Row[];
    }
    if (sql === 'DELETE FROM availability_rules WHERE user_id = ?') {
      const keep = d.availabilityRules.filter((r) => r.user_id !== params[0]);
      d.availabilityRules.length = 0;
      d.availabilityRules.push(...keep);
      return [];
    }
    if (sql.startsWith('INSERT INTO availability_rules')) {
      const [id, user_id, day_of_week, start_time, end_time, created_at] = params;
      d.availabilityRules.push({
        id,
        user_id,
        day_of_week,
        start_time,
        end_time,
        created_at,
      } as AvailabilityRule);
      return [];
    }

    // --- calendar connections ---
    if (sql === 'SELECT refresh_token FROM calendar_connections WHERE user_id = ?') {
      return d.calendarConnections
        .filter((c) => c.user_id === params[0])
        .map((c) => ({ refresh_token: c.refresh_token }));
    }

    throw new Error(`MockD1: unrecognized SQL: ${sql}`);
  }
}

// ---------------------------------------------------------------------------
// Env factory
// ---------------------------------------------------------------------------

export interface MockEnvBundle {
  env: Env;
  data: MockData;
  kv: MockKV;
  db: MockD1;
}

export function createMockEnv(): MockEnvBundle {
  const data: MockData = {
    users: [],
    eventTypes: [],
    availabilityRules: [],
    bookings: [],
    calendarConnections: [],
  };
  const kv = new MockKV();
  const db = new MockD1(data);

  const env: Env = {
    KV: kv as unknown as KVNamespace,
    DB: db as unknown as D1Database,
    GOOGLE_CLIENT_ID: 'test-client-id',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    SENDER_LOCAL_PART: 'kevin',
  };

  return { env, data, kv, db };
}

// ---------------------------------------------------------------------------
// Seed factories
// ---------------------------------------------------------------------------

export function seedUser(data: MockData, overrides: Partial<User> = {}): User {
  const now = Date.now();
  const user: User = {
    id: 'user-1',
    username: 'demo-owner',
    email: 'owner@example.com',
    full_name: 'Demo Owner',
    timezone: 'America/Denver',
    role: 'owner',
    created_at: now,
    updated_at: now,
    ...overrides,
  };
  data.users.push(user);
  return user;
}

export function seedEventType(
  data: MockData,
  overrides: Partial<EventType> = {}
): EventType {
  const now = Date.now();
  const eventType: EventType = {
    id: 'et-1',
    user_id: 'user-1',
    slug: 'meeting',
    name: '30 Minute Meeting',
    description: null,
    duration_minutes: 30,
    is_active: 1,
    days_forward_limit: 14,
    max_days_per_week: null,
    max_slots_per_day: null,
    sender_domain: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
  data.eventTypes.push(eventType);
  return eventType;
}

/** Mon-Fri 09:00-17:00 in the owner's timezone. */
export function seedRules(data: MockData, userId = 'user-1'): AvailabilityRule[] {
  const now = Date.now();
  const rules: AvailabilityRule[] = [1, 2, 3, 4, 5].map((day) => ({
    id: `rule-${userId}-${day}`,
    user_id: userId,
    day_of_week: day,
    start_time: '09:00',
    end_time: '17:00',
    created_at: now,
  }));
  data.availabilityRules.push(...rules);
  return rules;
}

export function seedBooking(
  data: MockData,
  overrides: Partial<Booking> = {}
): Booking {
  const now = Date.now();
  const start = Date.parse('2026-02-03T16:00:00.000Z');
  const booking: Booking = {
    id: 'booking-1',
    user_id: 'user-1',
    event_type_id: 'et-1',
    guest_name: 'Existing Guest',
    guest_email: 'existing@example.com',
    guest_notes: null,
    start_time: start,
    end_time: start + 30 * 60_000,
    timezone: 'America/Denver',
    status: 'confirmed',
    google_event_id: null,
    cancellation_reason: null,
    cancelled_at: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
  data.bookings.push(booking);
  return booking;
}

/**
 * Seed a KV access token with a far-future expires_at so getValidAccessToken
 * takes the fast path and never hits the Google token endpoint.
 */
export async function seedTokens(
  kv: MockKV,
  userId: string,
  expiresAt = Date.parse('2027-01-01T00:00:00.000Z')
): Promise<void> {
  await kv.put(
    `tokens:${userId}`,
    JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: expiresAt,
    })
  );
}

/** Seed a valid admin session in KV; returns the session id for the cookie. */
export async function seedSession(
  kv: MockKV,
  userId: string,
  email: string
): Promise<string> {
  const sessionId = crypto.randomUUID();
  await kv.put(
    `session:${sessionId}`,
    JSON.stringify({
      userId,
      email,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    })
  );
  return sessionId;
}

// ---------------------------------------------------------------------------
// Fetch stub for Google APIs
// ---------------------------------------------------------------------------

export interface StubFetchOptions {
  /** Busy blocks returned by the freeBusy endpoint (default: none). */
  busy?: Array<{ start: string; end: string }>;
  /** Event id returned by the calendar events insert (default: gcal-event-123). */
  eventId?: string;
  /** Make the calendar events insert respond 500. */
  failEventCreate?: boolean;
  /** Make the Resend email call respond 500. */
  failResend?: boolean;
  /** Access token returned by the token endpoint (default: stub-access-token). */
  accessToken?: string;
}

export interface FetchStub {
  calls: Array<{ url: string; init?: unknown }>;
  restore: () => void;
}

/**
 * Replace global fetch with a stub covering the Google endpoints the routes
 * call. Any unexpected URL throws. Call restore() in afterEach.
 */
export function stubFetch(options: StubFetchOptions = {}): FetchStub {
  const calls: Array<{ url: string; init?: unknown }> = [];
  const originalFetch = globalThis.fetch;

  const json = (body: unknown, status = 200): Response =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const fake = async (input: unknown, init?: unknown): Promise<Response> => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as { url: string }).url;
    calls.push({ url, init });

    if (url.includes('/freeBusy')) {
      return json({ calendars: { primary: { busy: options.busy ?? [] } } });
    }
    if (url.includes('oauth2.googleapis.com/token')) {
      return json({
        access_token: options.accessToken ?? 'stub-access-token',
        expires_in: 3600,
        token_type: 'Bearer',
        scope: '',
      });
    }
    if (url === 'https://api.resend.com/emails') {
      if (options.failResend) {
        return new Response('resend stub error', { status: 500 });
      }
      return json({ id: 'resend-email-1' });
    }
    if (/\/calendars\/[^/]+\/events/.test(url)) {
      if (options.failEventCreate) {
        return new Response('stub calendar error', { status: 500 });
      }
      return json({
        id: options.eventId ?? 'gcal-event-123',
        htmlLink: 'https://calendar.google.com/event?eid=stub',
      });
    }

    throw new Error(`stubFetch: unexpected fetch to ${url}`);
  };

  globalThis.fetch = fake as unknown as typeof globalThis.fetch;

  return {
    calls,
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}
