# Edge-Cal: AI Agent Context

Self-hosted Calendly alternative on Cloudflare Workers free tier. Fork-and-deploy
model: each user runs their own single-owner instance (not multi-tenant SaaS) —
committed config carries placeholders; forkers supply their own Google/Cloudflare
credentials via `wrangler.toml`, `.dev.vars`, and `wrangler secret`.

## Tech Stack

- **Runtime**: Cloudflare Workers, Hono 4.x, wrangler 4, TypeScript strict
- **Database**: D1 (SQLite) — durable data, refresh tokens
- **Cache**: KV — access tokens (1hr TTL), admin sessions (24h), OAuth CSRF state (10min)
- **APIs**: Google Calendar (freeBusy, event creation with attendee invites), Resend (optional confirmation email with .ics)
- **Tests**: Vitest — 200 tests (unit + route-level with mocked D1/KV); CI via GitHub Actions
- **Frontend**: Vanilla HTML/CSS/JS embedded in template literals — no build step
- **Design**: Refined Tech Luxury aesthetic (Fraunces + DM Sans, emerald accents)

## Project Structure

```
src/
├── index.ts               # Composition root: mounts routers, app.use('/admin/*', requireAdmin),
│                          #   app.onError/notFound (structured JSON logs, generic client errors)
├── html.ts                # escapeHtml() — REQUIRED for any request/DB-derived HTML interpolation
├── theme.ts               # Theme colors from URL parameters (strict 6-digit hex validation)
├── calendar-grid.ts       # Month grid layout (source is injected into the booking page script) + weekends=0
├── routes/
│   ├── booking.ts         # Public: booking page, POST /api/book (full server-side validation), confirmation
│   ├── admin-auth.ts      # Google OAuth login (KV CSRF state), logout; login doubles as calendar connect
│   ├── admin-event-types.ts # Event-type CRUD (owner-scoped queries)
│   ├── admin-availability.ts# Weekly availability editor
│   ├── debug.ts           # Home page (public) + /test/*, /debug/tokens (admin-gated, iterations clamped)
│   └── *.test.ts          # Route tests (app.request + mocks)
├── templates/             # Page HTML as pure functions (booking-page, confirmation,
│                          #   admin-dashboard, event-types-list, event-type-form, availability-grid)
├── test-utils/mock-env.ts # In-memory KV/D1 mocks (D1 mock pattern-matches known SQL, throws on unknown)
├── availability.ts        # Timezone-aware slot generation (Intl-based, owner's IANA tz) + tests
├── slot-limiting.ts       # applySlotLimits: days-forward / days-per-week / even-spread slots-per-day
├── oauth.ts               # Auth URL, token exchange/refresh, hybrid KV+D1 storage
├── calendar.ts            # freeBusy, calendar list, event creation (sendUpdates all|none param)
├── email.ts               # Resend confirmation email (HTML + text + .ics), guest/owner tz formatting
├── ics.ts                 # RFC 5545 builder: CRLF, 75-octet folding, UTC, text escaping
├── db.ts                  # All D1 queries (prepared statements; hasBookingConflict for double-booking)
├── session.ts             # KV sessions (__session cookie)
├── admin-middleware.ts    # requireAdmin
└── types.ts               # Env bindings + Google API types

migrations/                # 0001 schema (6 tables) · 0002 seed · 0003 slot limiting · 0004 conflict index · 0005 sender_domain
```

## Key Commands

```bash
npm run dev        # wrangler dev (localhost; session cookie auto-relaxes Secure)
npm test           # vitest run (200 tests) — run after every change
npm run typecheck  # tsc --noEmit
npm run deploy     # wrangler deploy
npx wrangler d1 execute gcal-scheduler --file=./migrations/FILE.sql --local   # --remote for prod
```

## Architecture Decisions

1. **Hybrid token storage**: refresh tokens in D1 (durable), access tokens in KV
   (1hr TTL + `expires_at` check with 5-min buffer). Benign documented race on refresh.
2. **Admin auth**: Google OAuth → email must match a `role='owner'` users row →
   KV session, `__session` HttpOnly/Secure/Lax cookie. `requireAdmin` applied once
   via `app.use('/admin/*')` in index.ts (auth routes mount first, so they stay open).
3. **Slot pipeline** (all owner-timezone via Intl): freeBusy + rules →
   `calculateAvailableSlots` (30-min stride) → `applySlotLimits` (scarcity display).
   `POST /api/book` re-validates server-side against the FULL valid slot set
   (pre-limiter — the limiter is cosmetic), derives `end` from duration, then
   `hasBookingConflict` before insert. Client input is never trusted.
4. **XSS discipline**: every request/DB-derived interpolation goes through
   `escapeHtml`; JSON embedded in `<script>` uses `JSON.stringify(...).replace(/</g,'\\u003c')`.
5. **Errors**: clients get generic messages; details go to Workers Logs as
   structured JSON (`console.error(JSON.stringify({msg, ...}))`); observability enabled.

## Current State

**Working**: public booking page, timezone-correct availability, server-validated
booking with conflict check, Google Calendar event + invite email on booking
(or, when `RESEND_API_KEY` is set and the event type has `sender_domain`, a Resend
confirmation from `SENDER_LOCAL_PART@sender_domain` with .ics and no Google attendee), admin
dashboard (event-type CRUD, availability editor), spec-compliant slot limiting
(even-spread), OAuth admin login, 200-test suite + CI.

**Planned**: booking cancellation flow (`cancelBooking()` in db.ts, no route yet),
team invitations (`invitations` table unused).

**Accepted residual risks** (documented in code): booking check-then-insert race
window (D1 has no cross-statement transactions here); token-refresh race (benign);
no rate limiting / Turnstile on `POST /api/book` yet.

## Gotchas

- **Sender is never client input**: the From domain comes only from `event_types.sender_domain`.
  Setup: verify a sending subdomain (e.g. `mail.example.com`) in Resend, route its inbound mail, `npx wrangler secret put RESEND_API_KEY`, set Sender domain
  on each event type. Resend failure is logged (`confirmation_email_failed`), booking still succeeds.
- **vitest.config.ts** limits tests to `src/**` so project skills under `.claude/` are not picked up.
- **Month navigation**: `currentMonth.setDate(1)` before `setMonth(+1)` (overflow bug).
- **Mobile CSS**: media queries may need `!important` due to source order.
- **Slot date keys**: client calendar matches slots by the exact `formatDate()` string
  ("Monday, February 3") — keep formats in sync.
- **D1 mock honesty**: `test-utils/mock-env.ts` throws on unrecognized SQL — adding a
  query to db.ts requires teaching the mock (intentional).
- **Seed data**: `migrations/0002_seed_owner.sql` and `wrangler.toml` carry local
  personalized values as uncommitted working-tree changes — never commit them (public repo).

## References

| Document | Purpose |
|----------|---------|
| AUDIT.md | 2026-08-07 audit findings + remediation status |
| knowledge/architecture.md | Route table, module map, KV keys, key flows |
| knowledge/database.md | Schema, queries, wrangler D1 operations |
| knowledge/implementation.md | UI/CSS details, date handling, token refresh |
| README.md | Human setup guide, deployment instructions |
| SETUP_GUIDE.md | Step-by-step Google Cloud + Cloudflare setup |
| plans/ | Feature specs (admin-dashboard, slot-limiting) |
