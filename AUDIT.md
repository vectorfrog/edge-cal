# Security & Best-Practices Audit — 2026-08-07

Consolidated findings from a security/correctness audit and a Cloudflare Workers
best-practices review. Verified against source at commit `0aa909f`.

## ✅ Remediation status (2026-08-07, same day)

All findings below were addressed in the working tree (81 tests + typecheck + dry-run
deploy green). Summary of dispositions:

- **#1 legacy OAuth hijack** — FIXED: `/oauth/*` routes deleted; connect via admin login only.
- **#2 client-trusted booking** — FIXED: full server-side validation, slot recompute,
  `end` derived from duration, `hasBookingConflict` + composite index (migration 0004).
  Residual: check-then-insert race window documented in code.
- **#3 unauthenticated debug endpoints** — FIXED: `requireAdmin` + iterations clamp.
- **#4 XSS** — FIXED: `escapeHtml` across all templates/routes; script-context JSON
  neutralized; regression tests in place.
- **#5 observability** — FIXED: `[observability]` enabled, `app.onError`/`notFound`,
  structured JSON logs, generic client errors.
- **#6 booking spam** — PARTIAL: email/length validation + slot validation landed;
  rate limiting / Turnstile still TODO (tracked below).
- **#7 preview KV = prod KV** — FIXED: preview_id removed entirely; plain
  `wrangler dev` is local-only, and `--remote` now requires deliberately creating
  a dedicated preview namespace (instructions in wrangler.toml).
- **#8 IDOR** — FIXED: owner-scoped queries; zero-row updates surface not-found; tested.
- **#9 stale toolchain** — FIXED: wrangler 4.120, workers-types 5, compat date 2026-08-01.
- **#10 tests can't run** — FIXED: vitest wired, 81 tests, GitHub Actions CI.
- **#11 sequential fetches** — FIXED: `Promise.all` in booking flow.
- Low/informational — dead db exports removed (cancellation helpers kept),
  slot-limiting comments now match behavior (spec-compliant clustering implemented,
  4 real bugs fixed incl. timezone correctness in owner IANA tz), `gmail.send` scope
  dropped, refresh race documented, localhost cookie fix, honest confirmation copy,
  503 for not-connected. NOT done: file-split of large *templates* (they are honest
  single-responsibility view files), Queue-based orphan-event reconciliation,
  `wrangler types` generated Env, smart placement experiment.

**Post-remediation review round** (multi-agent, high effort): 10 additional verified
correctness findings, all fixed same day with regression tests — split availability
rules dropped after the first block per weekday; booking-page calendar hid the
owner's current day for visitors in later timezones; preview KV pointed at prod;
debug routes hardcoded `user_owner_001` (broken on forks); calendar invite emailed
before the D1 insert (ghost events); no shim for the deleted legacy `/oauth/*`
(stranded upgraders — now 301 + a 410 explainer page); page-load-to-submit lag
caused spurious 409s (10-min grace added); partial admin form posts silently reset
`days_forward_limit`/`is_active`; `127.0.0.1` dev logins never stuck. Final state:
88 tests green under three TZ environments, tsc clean, dry-run deploy OK.

**Still open / recommended next**: Turnstile or KV rate limiter on `POST /api/book`;
booking cancellation flow; Gmail confirmation emails.

---

# Original findings (2026-08-07, pre-remediation)

## Critical

### 1. Legacy OAuth flow allows calendar-connection hijack

`src/index.ts:123-167` — `/oauth/start` and `/oauth/callback` have no auth and no
CSRF/state validation; `state` defaults to `user_owner_001` and the callback stores
tokens under it. Anyone can complete the flow with **their own** Google account and
overwrite the owner's `calendar_connections` row, redirecting all bookings to their
calendar. The `/admin/auth/*` flow already does this correctly (KV one-time state,
email + role verification).
**Fix**: delete the legacy `/oauth/*` routes; point "Connect Calendar" links at
`/admin/auth/start`. The callback also dumps the full token response (including the
refresh token) into the HTML page (`src/index.ts:158-160`) — that goes too.

## High

### 2. `POST /api/book` trusts client-supplied times (double-booking + limit bypass)

`src/index.ts:1531-1631` — `start`/`end` come straight from the request body. No check
that the slot matches an offered slot, is inside availability rules, isn't in the past,
matches `duration_minutes`, or is still free. Availability + slot-limiting are
display-side only, and there's no unique constraint on the time slot, so two guests can
book the same time (check-then-insert race). `new Date(garbage).getTime()` also stores
`NaN`.
**Fix**: recompute valid slots server-side, reject non-matching `start`, derive
`end = start + duration_minutes`, re-check free/busy + a D1 conflict query
(`WHERE user_id=? AND status='confirmed' AND start_time < ? AND end_time > ?`)
immediately before insert. Add composite index `(user_id, start_time)` on bookings.

### 3. Unauthenticated debug endpoints expose calendar data and quota

`src/index.ts:316-422` — `/test/calendars`, `/test/freebusy`, `/test/performance`,
`/debug/tokens` use the owner's token with no auth. `/test/performance?iterations=N`
is an unbounded loop of Google API calls (quota burn).
**Fix**: gate behind `requireAdmin` (or delete); clamp `iterations`.

### 4. Reflected XSS — no HTML escaping anywhere in the codebase

- `/booking/confirmed?id=` echoed unescaped (`src/index.ts:1689`) — public.
- `:username`/`:event` path params echoed into 404 pages (`src/index.ts:437,452`) — public.
- `?error=`/`?success=` flash params on admin pages (`src/index.ts:2232-2233,2488,2802`) —
  exploitable via crafted link to a logged-in admin (GET + SameSite=Lax).

**Fix**: add a shared `escapeHtml()` and apply to every interpolation of
request-derived or DB-derived text. Guest booking fields are stored unescaped and not
yet rendered anywhere — escape at output when a bookings UI is added (latent stored XSS).

### 5. No production observability

`wrangler.toml` has no `[observability]` block — zero Workers Logs in production.
Also no `app.onError`/`app.notFound` (unhandled errors surface as raw 500s), and many
handlers return `String(error)` to clients (leaks Google API bodies/internal detail;
~12 sites, e.g. `src/index.ts:165,190,288,1628`).
**Fix**: enable observability, add `app.onError` with structured JSON logging, return
generic error messages.

## Medium

1. **Booking spam**: `POST /api/book` is unauthenticated, creates real calendar events
   with `?sendUpdates=all` (Google emails the attacker-supplied attendee), no email
   format validation, no length caps, no rate limiting. Consider Turnstile + a KV rate
   limiter alongside fix #2.
2. **KV preview_id == production id** (`wrangler.toml:12-13`): `wrangler dev --remote`
   reads/writes production tokens and sessions. Create a separate preview namespace.
3. **IDOR (latent)**: event-type edit/update/delete queries have no `user_id` predicate
   (`src/db.ts:320`, used at `src/index.ts:2874,2956`). Harmless single-owner; wrong
   the moment a second user exists. Add `AND user_id = ?`.
4. **compatibility_date is 18 months old** (`2025-01-28`); wrangler is v3 (maintenance
   mode, lockfile 3.114.17) — bump both.
5. **Tests can't run**: `src/slot-limiting.test.ts` (497 lines, good coverage) but no
    vitest dependency, no test script, tests excluded from tsconfig.
    Fix: `npm i -D vitest` + `"test": "vitest run"`.
6. **Sequential fetches**: booking page does freeBusy (Google) then availability rules
    (D1) serially (`src/index.ts:481-487`); `/api/book` similar (`:1553-1565`).
    Use `Promise.all`.

## Low / informational

- Google event is created **before** the D1 insert; failure handling on either side
  leaves an orphan event or a booking invisible to freeBusy (`src/index.ts:1576-1615`).
- Token-refresh race in `getValidAccessToken` — two concurrent refreshes; benign
  (Google tolerates reuse), just wasted latency.
- Slot generation uses the Worker's clock (UTC) — `users.timezone` is applied to the
  Google event but not to slot windows.
- `calendar_connections.calendar_id` is stored but never read; all calls hardcode `'primary'`.
- Session cookie is `secure: true` unconditionally → won't set over plain-HTTP
  `wrangler dev` on localhost.
- Hand-written `Env` in `src/types.ts` — prefer `wrangler types`.
- `src/index.ts` is 3,515 lines (~90% embedded HTML) vs the 200-line project guideline.
  Mechanical split: `routes/{booking,admin-auth,admin-event-types,admin-availability,debug}.ts`
  - `templates/` + shared `html.ts` (escapeHtml + layout); the new/edit event-type forms
  are near-duplicates (~500 lines reclaimable). Mount admin routers with
  `router.use('*', requireAdmin)` instead of per-route middleware.
- Dead code: `getUserById`, `getAllUsers`, `getEventTypesByUser`, `deleteAvailabilityRules`,
  `getBookingsByUser`, `getBookingsByGuestEmail`, `updateGoogleEventId`, `cancelBooking`
  are exported but unused; `getBookingById` imported in index.ts but unused.
- `slot-limiting.ts` doc comments describe removed behavior ("cluster near bookings",
  "10am–2pm window") — both helpers now just random-sample.
- `oauth.ts` requests the `gmail.send` scope but nothing uses Gmail yet.

## What's already solid (keep)

- **SQL injection: clean** — 100% prepared statements with `.bind()`, including the
  dynamic `updateEventType` (only fixed column names interpolated).
- **Session security** — `crypto.randomUUID()` IDs, server-side KV storage, HttpOnly/
  Secure/SameSite=Lax cookie, TTL + explicit expiry re-check, proper logout.
- **Admin OAuth flow** — KV-backed one-time CSRF state (10-min TTL), Google userinfo
  email verified against a `role='owner'` DB row.
- **Secrets hygiene** — `.dev.vars` gitignored, only `.dev.vars.example` committed,
  secrets only via `env`.
- **Token architecture** — refresh token in D1, access token in KV with TTL **and**
  app-level `expires_at` + 5-min buffer.
- **Atomic availability replace** via `db.batch()`; good FK/index/CHECK hygiene in
  migrations; thorough admin form validation.
- No floating promises, no global mutable state.

## Suggested order of attack

1. Delete legacy `/oauth/*`; gate `/test/*` + `/debug/*` (#1, #3)
2. `escapeHtml()` + apply everywhere (#4)
3. Server-side slot re-validation + conflict check in `/api/book` (#2, #6)
4. Observability + `app.onError` + generic errors (#5)
5. Vitest wiring so the existing suite runs (#10), then the file split
