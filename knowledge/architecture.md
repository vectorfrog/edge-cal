# Architecture Reference

Route inventory, module map, KV layout, and key flows. Verified 2026-08-07
(post-remediation refactor; routes live in `src/routes/`, pages in `src/templates/`).

## Routes (20)

Auth model: `src/index.ts` mounts admin-auth first, then `app.use('/admin/*', requireAdmin)`,
then the protected admin routers — so `/admin/auth/*` and `/admin/logout` stay open while
every other `/admin/*` path (including unknown ones) requires a session. `/test/*` and
`/debug/tokens` carry per-route `requireAdmin` in debug.ts.

| Method | Path | File | Auth |
|--------|------|------|------|
| GET | `/` | routes/debug.ts | public |
| GET | `/test/calendars`, `/test/freebusy`, `/test/performance` (iterations clamped ≤20), `/debug/tokens` (metadata only, never token values) | routes/debug.ts | requireAdmin |
| GET | `/admin/auth/start`, `/admin/auth/callback`, `/admin/logout` | routes/admin-auth.ts | open (they are the gate) |
| GET | `/book/:username/:event` | routes/booking.ts | public |
| POST | `/api/book` | routes/booking.ts | public (fully server-validated) |
| GET | `/booking/confirmed?id=<uuid>` | routes/booking.ts | public (UUID-validated) |
| GET | `/admin` | routes/admin-event-types.ts | requireAdmin |
| GET/POST | `/admin/event-types`, `/new`, `/:id/edit`, `/:id`, `/:id/delete` | routes/admin-event-types.ts | requireAdmin |
| GET/POST | `/admin/availability` | routes/admin-availability.ts | requireAdmin |

The legacy unauthenticated `/oauth/start` + `/oauth/callback` flow was DELETED
(2026-08-07): it had no CSRF state and allowed calendar-connection hijack. Calendar
connect now happens only through admin login.

## Module Map

- **index.ts** (~60 lines): composition root; `app.onError` / `app.notFound`
  (structured JSON `console.error`, generic client messages, JSON for `/api/*`).
- **html.ts**: `escapeHtml(value)` — mandatory for request/DB-derived HTML
  interpolation. `<script>` JSON uses `JSON.stringify(...).replace(/</g,'\\u003c')` instead.
- **routes/booking.ts**: shared `computeAvailability()` (Promise.all freeBusy+rules,
  owner-timezone slots) used by page render AND `POST /api/book` re-validation.
  POST validates: field types/lengths (name ≤200, email regex ≤254, notes ≤2000),
  start must equal a recomputed valid slot (409), `end` derived from duration
  (client's ignored), `hasBookingConflict` before insert (409), calendar failure
  tolerated (booking kept, `google_event_id` null, loud log).
- **oauth.ts**: scopes openid/email/calendar.readonly/calendar.events (gmail.send
  removed until the feature exists). `getValidAccessToken`: KV fast path (5-min
  buffer) → D1 refresh token → refresh → re-cache (documented benign race).
- **session.ts / admin-middleware.ts**: `crypto.randomUUID()` KV sessions, 24h TTL +
  expiry re-check; `requireAdmin` sets `userId`/`userEmail` vars; role checked at login.
  Cookie `Secure` except on localhost (wrangler dev).
- **calendar.ts**: `getFreeBusy`, `getCalendarList`, `createCalendarEvent`
  (`?sendUpdates=all` → Google emails the attendee), `runPerformanceTest`. Calendar
  hardcoded `'primary'`.
- **availability.ts**: `calculateAvailableSlots(busy, rules, duration, daysAhead, timezone)`
  — all date math in the owner's IANA tz via Intl helpers (`getZonedParts`,
  `zonedTimeToUtc`, DST-safe); 30-min stride; `DEFAULT_AVAILABILITY` Mon–Fri 9–5 fallback.
- **slot-limiting.ts**: `applySlotLimits(slots, busy, config, now, timezone, rng?)` —
  days-forward → busiest/evenly-distributed day selection → spec-compliant cluster
  near bookings / preferred-window (10am–2pm) per-day capping; injectable rng for tests.
- **db.ts**: prepared statements only. Owner-scoped `getEventTypeById`/`updateEventType`
  (returns false on zero rows → routes surface not-found); `hasBookingConflict(db,
  userId, start, end)`; `replaceAvailabilityRules` via `db.batch()`. Retained for
  planned features: `getBookingById`, `getBookingsByUser`, `cancelBooking`.
- **test-utils/mock-env.ts**: Map-backed KV, pattern-matched D1 mock (throws on
  unknown SQL — teach it when adding queries), seed factories, Google `stubFetch`.

## KV Key Layout

| Key | Value | TTL |
|-----|-------|-----|
| `tokens:{userId}` | `{access_token, refresh_token, expires_at}` | 3600s |
| `session:{uuid}` | `{userId, email, expiresAt}` | 86400s |
| `oauth_state:{uuid}` | `'pending'` (CSRF marker for admin login) | 600s |

## Key Flows

### Visitor booking

1. `GET /book/:username/:event`: user → event type (active) → token →
   `computeAvailability` (freeBusy ∥ rules, owner tz) → `applySlotLimits` →
   slots embedded as script-safe JSON.
2. Client POSTs `{username, event, start, end, name, email, notes}`.
3. Server: field validation → recompute FULL valid slot set → `start` must match
   exactly (409 otherwise) → `end = start + duration` → `hasBookingConflict` (409)
   → `createCalendarEvent` (attendee invite; failure tolerated + logged) →
   `createBooking`. Response `{success, bookingId}` → `/booking/confirmed?id=`.

### Admin login

`/admin/*` without cookie → `/admin/auth/start` (state → KV 600s) → Google →
callback validates+deletes state → userinfo email → must be `role='owner'` row →
`storeTokens` (doubles as calendar connect) → session + cookie → `/admin`.

### Token refresh

KV hit with >5min left → cached. Else D1 refresh token (null → "not connected") →
Google refresh → re-cache 3600s. Failures throw to route handlers → onError.

## Config Surface

- **Bindings**: `KV`, `DB` (D1 name `gcal-scheduler`). Committed wrangler.toml keeps
  PLACEHOLDER ids (fork-and-deploy); real ids live as uncommitted local changes.
- **Secrets**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (.dev.vars / wrangler secret).
- **Observability**: enabled in wrangler.toml; all logs structured JSON.
- **Runtime config from D1**: `users.{username,email,role,timezone,full_name}`;
  `event_types.{duration_minutes,is_active,days_forward_limit,max_days_per_week,max_slots_per_day}`;
  `availability_rules`; `calendar_connections.refresh_token` (`calendar_id` stored
  but unused — all calls use `'primary'`).
- **Hardcoded**: 30-min slot stride, 5-min token buffer, 24h sessions, clamp ≤20
  performance iterations.

## Testing

81 Vitest tests: `availability.test.ts` (15), `slot-limiting.test.ts` (22, seeded
rng + fake timers, TZ-independent), `routes/booking.test.ts` (23), `routes/admin.test.ts`
(21). Route tests drive `app.request(path, init, mockEnv)`. CI: `.github/workflows/ci.yml`
(npm ci → typecheck → test).
