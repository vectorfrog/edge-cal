/**
 * Route-level tests for admin auth gating, IDOR protection, XSS escaping,
 * and the global 404/500 handlers.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import app from '../index';
import { SESSION_COOKIE_NAME } from '../session';
import {
  createMockEnv,
  seedUser,
  seedEventType,
  seedBooking,
  seedSession,
  type MockEnvBundle,
} from '../test-utils/mock-env';

let bundle: MockEnvBundle;

beforeEach(() => {
  bundle = createMockEnv();
});

function cookieHeader(sessionId: string): Record<string, string> {
  return { Cookie: `${SESSION_COOKIE_NAME}=${sessionId}` };
}

describe('auth gating', () => {
  const protectedRoutes: Array<[string, string]> = [
    ['GET', '/admin'],
    ['GET', '/admin/event-types'],
    ['GET', '/admin/event-types/new'],
    ['GET', '/admin/event-types/some-id/edit'],
    ['GET', '/admin/availability'],
    ['POST', '/admin/event-types'],
    ['POST', '/admin/event-types/some-id'],
    ['POST', '/admin/event-types/some-id/delete'],
    ['POST', '/admin/availability'],
    ['GET', '/test/calendars'],
    ['GET', '/test/freebusy'],
    ['GET', '/test/performance'],
    ['GET', '/debug/tokens'],
  ];

  it.each(protectedRoutes)(
    '%s %s redirects to /admin/auth/start without a session cookie',
    async (method, path) => {
      const res = await app.request(path, { method }, bundle.env);

      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/admin/auth/start');
    }
  );

  it('rejects a session cookie that does not exist in KV', async () => {
    const res = await app.request(
      '/admin',
      { headers: cookieHeader('bogus-session-id') },
      bundle.env
    );

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/admin/auth/start');
  });

  it('GET /admin with a valid session returns 200 and shows the user email', async () => {
    const user = seedUser(bundle.data);
    const sessionId = await seedSession(bundle.kv, user.id, user.email);

    const res = await app.request(
      '/admin',
      { headers: cookieHeader(sessionId) },
      bundle.env
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('owner@example.com');
  });
});

describe('IDOR protection', () => {
  let sessionId: string;

  beforeEach(async () => {
    const alice = seedUser(bundle.data, {
      id: 'user-a',
      username: 'alice',
      email: 'alice@example.com',
    });
    seedUser(bundle.data, {
      id: 'user-b',
      username: 'bob',
      email: 'bob@example.com',
    });
    seedEventType(bundle.data, {
      id: 'et-a',
      user_id: 'user-a',
      slug: 'intro',
      name: 'Alice Intro Call',
    });
    seedEventType(bundle.data, {
      id: 'et-b',
      user_id: 'user-b',
      slug: 'secret',
      name: 'Bob Secret Meeting',
      duration_minutes: 30,
    });
    sessionId = await seedSession(bundle.kv, alice.id, alice.email);
  });

  it("GET edit form for another user's event type does not render it", async () => {
    const res = await app.request(
      '/admin/event-types/et-b/edit',
      { headers: cookieHeader(sessionId) },
      bundle.env
    );

    // Not-found redirect, never Bob's data.
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain('/admin/event-types?error=');
    const body = await res.text();
    expect(body).not.toContain('Bob Secret Meeting');
  });

  it('partial update leaves omitted config fields unchanged', async () => {
    seedEventType(bundle.data, {
      id: 'et-a90',
      user_id: 'user-a',
      slug: 'longwindow',
      name: 'Long Window',
      days_forward_limit: 90,
      is_active: 1,
    });

    // No days_forward_limit or is_active in the form — must not reset them.
    const form = new URLSearchParams({
      name: 'Long Window Renamed',
      slug: 'longwindow',
      duration_minutes: '30',
    });

    const res = await app.request(
      '/admin/event-types/et-a90',
      {
        method: 'POST',
        headers: {
          ...cookieHeader(sessionId),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
      bundle.env
    );

    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain('success=');
    const row = bundle.data.eventTypes.find((e) => e.id === 'et-a90')!;
    expect(row.name).toBe('Long Window Renamed');
    expect(row.days_forward_limit).toBe(90);
    expect(row.is_active).toBe(1);
  });

  it('rejects a non-binary is_active value', async () => {
    const form = new URLSearchParams({
      name: 'Alice Intro Call',
      slug: 'intro',
      duration_minutes: '30',
      is_active: 'banana',
    });

    const res = await app.request(
      '/admin/event-types/et-a',
      {
        method: 'POST',
        headers: {
          ...cookieHeader(sessionId),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
      bundle.env
    );

    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain(
      encodeURIComponent('Active status must be 0 or 1')
    );
    const row = bundle.data.eventTypes.find((e) => e.id === 'et-a')!;
    expect(row.is_active).toBe(1);
  });

  it("POST update against another user's event type does not modify it", async () => {
    const form = new URLSearchParams({
      name: 'Hacked Name',
      slug: 'hacked',
      duration_minutes: '45',
      is_active: '1',
      days_forward_limit: '14',
    });

    const res = await app.request(
      '/admin/event-types/et-b',
      {
        method: 'POST',
        headers: {
          ...cookieHeader(sessionId),
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
      bundle.env
    );

    // Zero-row update (scoped to WHERE id = ? AND user_id = <alice>) must
    // surface as not-found, and Bob's row must be untouched.
    expect(res.status).toBe(302);
    expect(res.headers.get('Location')).toContain(
      `error=${encodeURIComponent('Event type not found')}`
    );
    const bobEventType = bundle.data.eventTypes.find((e) => e.id === 'et-b')!;
    expect(bobEventType.name).toBe('Bob Secret Meeting');
    expect(bobEventType.slug).toBe('secret');
    expect(bobEventType.duration_minutes).toBe(30);
  });
});

describe('sender_domain admin form', () => {
  let sessionId: string;

  beforeEach(async () => {
    const alice = seedUser(bundle.data, { id: 'user-a', username: 'alice', email: 'alice@example.com' });
    seedEventType(bundle.data, { id: 'et-a', user_id: 'user-a', slug: 'intro', name: 'Intro' });
    sessionId = await seedSession(bundle.kv, alice.id, alice.email);
  });

  function post(path: string, fields: Record<string, string>) {
    return app.request(
      path,
      {
        method: 'POST',
        headers: { ...cookieHeader(sessionId), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(fields).toString(),
      },
      bundle.env
    );
  }

  const update = (sender_domain?: string) =>
    post('/admin/event-types/et-a', {
      name: 'Intro',
      slug: 'intro',
      duration_minutes: '30',
      ...(sender_domain === undefined ? {} : { sender_domain }),
    });

  it('saves a valid domain on update', async () => {
    const res = await update('championmetrics.com');
    expect(res.headers.get('location')).toContain('success=');
    expect(bundle.data.eventTypes[0].sender_domain).toBe('championmetrics.com');
  });

  it('trims whitespace and treats empty as null', async () => {
    await update('  a.example.org ');
    expect(bundle.data.eventTypes[0].sender_domain).toBe('a.example.org');
    await update('   ');
    expect(bundle.data.eventTypes[0].sender_domain).toBeNull();
  });

  it('keeps the stored value when the field is absent', async () => {
    bundle.data.eventTypes[0].sender_domain = 'keep.example.org';
    await update();
    expect(bundle.data.eventTypes[0].sender_domain).toBe('keep.example.org');
  });

  it.each(['Example.com', 'nodot', 'a b.com', 'a.com/path', 'http://a.com', 'a@b.com', 'a..com'])(
    'rejects invalid domain %s on update',
    async (bad) => {
      const res = await update(bad);
      expect(res.headers.get('location')).toContain('error=');
      expect(decodeURIComponent(res.headers.get('location')!)).toContain('Sender domain');
      expect(bundle.data.eventTypes[0].sender_domain).toBeNull();
    }
  );

  it('saves on create and rejects bad values on create', async () => {
    const ok = await post('/admin/event-types', {
      name: 'New', slug: 'new', duration_minutes: '30', sender_domain: 'site.example.org',
    });
    expect(ok.headers.get('location')).toContain('success=');
    expect(bundle.data.eventTypes.find((e) => e.slug === 'new')!.sender_domain).toBe('site.example.org');

    const bad = await post('/admin/event-types', {
      name: 'Bad', slug: 'bad', duration_minutes: '30', sender_domain: 'BAD_domain',
    });
    expect(bad.headers.get('location')).toContain('/admin/event-types/new?error=');
    expect(bundle.data.eventTypes.find((e) => e.slug === 'bad')).toBeUndefined();
  });

  it('renders the stored domain escaped in the edit form', async () => {
    bundle.data.eventTypes[0].sender_domain = '"><script>x</script>';
    const res = await app.request('/admin/event-types/et-a/edit', { headers: cookieHeader(sessionId) }, bundle.env);
    const html = await res.text();
    expect(html).not.toContain('"><script>x</script>');
    expect(html).toContain('&quot;&gt;&lt;script&gt;');
  });
});

describe('XSS regression', () => {
  it('escapes an injected ?error= payload on the event types list', async () => {
    const user = seedUser(bundle.data);
    const sessionId = await seedSession(bundle.kv, user.id, user.email);
    const payload = '<img src=x onerror=alert(1)>';

    const res = await app.request(
      `/admin/event-types?error=${encodeURIComponent(payload)}`,
      { headers: cookieHeader(sessionId) },
      bundle.env
    );

    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain('<img src=x');
    expect(body).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('public routes and error handlers', () => {
  it('GET / (home) is public and returns 200', async () => {
    const res = await app.request('/', {}, bundle.env);

    expect(res.status).toBe(200);
    expect(await res.text()).toContain('Edge-Cal');
  });

  it('GET /nonexistent returns the global 404 handler', async () => {
    const res = await app.request('/nonexistent', {}, bundle.env);

    expect(res.status).toBe(404);
    expect(await res.text()).toContain('Page not found');
  });

  it('a route that throws returns the generic 500 with no error detail', async () => {
    const user = seedUser(bundle.data);
    const sessionId = await seedSession(bundle.kv, user.id, user.email);

    // GET /admin/availability has no try/catch around the rules query, so a
    // DB failure there reaches the global onError handler.
    bundle.db.failOn('availability_rules', 'SECRET_DB_DETAIL');

    const res = await app.request(
      '/admin/availability',
      { headers: cookieHeader(sessionId) },
      bundle.env
    );

    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).toContain('Something went wrong');
    expect(body).not.toContain('SECRET_DB_DETAIL');
  });
});

describe('event type delete', () => {
  let sessionId: string;

  beforeEach(async () => {
    const alice = seedUser(bundle.data, { id: 'user-a', email: 'alice@example.com' });
    seedUser(bundle.data, { id: 'user-b', email: 'bob@example.com' });
    seedEventType(bundle.data, { id: 'et-a', user_id: 'user-a', slug: 'intro', name: 'Alice Intro Call' });
    seedEventType(bundle.data, { id: 'et-a2', user_id: 'user-a', slug: 'other', name: 'Alice Other Call' });
    seedEventType(bundle.data, { id: 'et-b', user_id: 'user-b', slug: 'secret', name: 'Bob Secret Meeting' });
    sessionId = await seedSession(bundle.kv, alice.id, alice.email);
  });

  function del(id: string) {
    return app.request(
      `/admin/event-types/${id}/delete`,
      { method: 'POST', headers: cookieHeader(sessionId) },
      bundle.env
    );
  }

  it('removes the row so it no longer appears in the list', async () => {
    const res = await del('et-a');

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain(
      encodeURIComponent('Event type deleted successfully')
    );
    expect(bundle.data.eventTypes.find((e) => e.id === 'et-a')).toBeUndefined();

    const list = await app.request(
      '/admin/event-types',
      { headers: cookieHeader(sessionId) },
      bundle.env
    );
    const body = await list.text();
    expect(body).not.toContain('Alice Intro Call');
    expect(body).toContain('Alice Other Call');
  });

  it("does not delete another owner's event type", async () => {
    const res = await del('et-b');

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain(encodeURIComponent('Event type not found'));
    expect(bundle.data.eventTypes.find((e) => e.id === 'et-b')).toBeDefined();
  });

  it('redirects with not found for an unknown id', async () => {
    const res = await del('nope');

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toContain(encodeURIComponent('Event type not found'));
    expect(bundle.data.eventTypes).toHaveLength(3);
  });

  it('cascades to bookings of the deleted type only', async () => {
    seedBooking(bundle.data, { id: 'bk-1', user_id: 'user-a', event_type_id: 'et-a' });
    seedBooking(bundle.data, { id: 'bk-2', user_id: 'user-a', event_type_id: 'et-a2' });

    await del('et-a');

    expect(bundle.data.bookings.map((b) => b.id)).toEqual(['bk-2']);
  });

  it('shows the permanent-delete confirm text without breaking the attribute', async () => {
    const list = await app.request(
      '/admin/event-types',
      { headers: cookieHeader(sessionId) },
      bundle.env
    );
    expect(await list.text()).toContain(
      "confirm('Delete this event type permanently? Its booking records are also removed.')"
    );
  });
});
