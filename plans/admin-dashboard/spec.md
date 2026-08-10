# Admin Dashboard Spec

> Status: Approved
> Created: 2025-01-30

## Goals

- Protect admin routes with Google OAuth authentication
- Allow owner to edit existing event types (name, duration, active status)
- Allow owner to create new event types
- Allow owner to edit availability rules (weekly schedule)
- Simple, functional UI matching the existing Refined Tech Luxury aesthetic

## Boundaries

- **Single user only** — no team/multi-user support (fork-and-deploy model)
- **No account creation** — owner is seeded in database, OAuth just verifies identity
- **No password auth** — Google OAuth only
- **No public registration** — admin access only for pre-configured email

## Interface

### Authentication

#### `GET /admin`

Redirects to Google OAuth if not authenticated, otherwise shows dashboard.

#### `GET /admin/auth/callback`

Handles Google OAuth callback, creates session.

#### `GET /admin/logout`

Clears session, redirects to home.

### Session Management

Sessions stored in KV with 24-hour TTL:

```
Key: session:{sessionId}
Value: { userId: string, email: string, expiresAt: number }
```

Session ID stored in `__session` cookie (HttpOnly, Secure, SameSite=Lax).

### Event Types Management

#### `GET /admin/event-types`

Lists all event types for the owner.

Response: HTML page with table of event types.

#### `GET /admin/event-types/:id/edit`

Edit form for existing event type.

#### `POST /admin/event-types/:id`

Updates event type.

Request (form data):

```
name: string
slug: string
description: string (optional)
duration_minutes: number
is_active: boolean
```

#### `GET /admin/event-types/new`

Form to create new event type.

#### `POST /admin/event-types`

Creates new event type.

Request (form data):

```
name: string
slug: string
description: string (optional)
duration_minutes: number
```

#### `POST /admin/event-types/:id/delete`

Soft-deletes event type (sets is_active = 0).

### Availability Rules Management

#### `GET /admin/availability`

Shows weekly availability grid.

#### `POST /admin/availability`

Updates all availability rules (replaces existing).

Request (form data):

```
rules: JSON array of { day_of_week: number, start_time: string, end_time: string }
```

## Expected Behavior

### Happy Path: First Admin Visit

1. User visits `/admin`
2. No session cookie found → redirect to Google OAuth
3. User consents on Google
4. Callback receives code → exchange for tokens
5. Verify email matches owner in database
6. Create session in KV, set cookie
7. Redirect to `/admin` → shows dashboard

### Happy Path: Edit Event Type

1. User clicks "Edit" on event type row
2. Form loads with current values
3. User changes duration from 30 to 45 minutes
4. Submits form
5. Database updated
6. Redirects to event types list with success message

### Happy Path: Create Event Type

1. User clicks "New Event Type"
2. Empty form appears
3. User fills: name="Quick Call", slug="quick", duration=15
4. Submits form
5. Database inserts new row
6. Redirects to list with success message

### Happy Path: Edit Availability

1. User visits `/admin/availability`
2. Grid shows current weekly schedule
3. User clicks Monday 9am-5pm, changes to 10am-6pm
4. User adds Saturday 9am-12pm
5. Clicks Save
6. All rules replaced in database
7. Success message shown

### Edge Cases

- **Slug collision**: Creating event type with existing slug → 400 error, form shows "Slug already exists"
- **Invalid times**: End time before start time → 400 error, "End time must be after start time"
- **Empty name**: → 400 error, "Name is required"

### Error Cases

- **Email mismatch**: OAuth email doesn't match owner → 403 "Access denied. This admin is configured for {owner_email}"
- **OAuth cancelled**: User cancels on Google → redirect to `/` with no error
- **Session expired**: 24hr cookie expired → redirect to OAuth flow
- **Invalid session**: Cookie exists but KV entry missing → clear cookie, redirect to OAuth

## Security Requirements

- Session cookies must be HttpOnly, Secure (in production), SameSite=Lax
- All POST routes verify session before processing
- CSRF protection via SameSite cookie + form tokens (optional for MVP)
- OAuth state parameter to prevent CSRF on callback

## UI Components Needed

1. **Admin layout** — Nav bar with logo, "Event Types", "Availability", "Logout"
2. **Event types table** — Name, slug, duration, active status, edit/delete actions
3. **Event type form** — Fields for name, slug, description, duration, active toggle
4. **Availability grid** — 7-day week view, time blocks, add/remove slots
5. **Flash messages** — Success/error notifications

## Open Questions

1. Should deleting an event type be soft delete (is_active=0) or hard delete?
   → **Resolved: Soft delete** — keeps booking history intact

2. Should availability use 30-min or 15-min granularity?
   → **Resolved: 15-minute blocks** — allows flexibility for short meetings

3. Should we show a "Preview booking page" link in admin?
   → **Resolved: Yes** — helpful for testing
