# Database Reference

D1 (SQLite) schema and common operations.

Migrations: `0001_initial_schema.sql` (all 6 tables + indexes),
`0002_seed_owner.sql` (owner/event-type/availability seed — customize per deployment),
`0003_add_slot_limiting.sql` (3 columns on event_types). Timestamps default via
`cast(strftime('%s','now') * 1000 as integer)` (Unix ms).

## Schema Overview

```sql
-- Core tables
users                  -- Calendar owners
event_types           -- Booking types (30min, 60min, etc.)
availability_rules    -- Weekly schedule
bookings              -- Confirmed appointments
calendar_connections  -- OAuth refresh tokens
invitations           -- Future: team member invites
```

## Table Details

### users

```sql
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,  -- URL slug
    email TEXT NOT NULL,
    full_name TEXT,
    timezone TEXT NOT NULL DEFAULT 'America/New_York',
    role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('owner', 'member')),
    created_at INTEGER NOT NULL,    -- Unix ms
    updated_at INTEGER NOT NULL
);
```

### event_types

```sql
CREATE TABLE event_types (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slug TEXT NOT NULL,             -- URL path component
    name TEXT NOT NULL,             -- Display name
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    -- Added by 0003_add_slot_limiting.sql:
    max_slots_per_day INTEGER DEFAULT NULL,   -- CHECK NULL or 1-20
    days_forward_limit INTEGER DEFAULT 14,    -- CHECK 1-90
    max_days_per_week INTEGER DEFAULT NULL    -- CHECK NULL or 1-7
);
```

### availability_rules

```sql
CREATE TABLE availability_rules (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK(day_of_week >= 0 AND day_of_week <= 6),
    start_time TEXT NOT NULL,       -- "09:00"
    end_time TEXT NOT NULL,         -- "17:00"
    created_at INTEGER NOT NULL
);
-- day_of_week: 0=Sunday, 1=Monday, ..., 6=Saturday
```

### bookings

```sql
CREATE TABLE bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    event_type_id TEXT NOT NULL REFERENCES event_types(id),
    guest_name TEXT NOT NULL,
    guest_email TEXT NOT NULL,
    guest_notes TEXT,
    start_time INTEGER NOT NULL,    -- Unix ms
    end_time INTEGER NOT NULL,
    timezone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled', 'completed')),
    google_event_id TEXT,           -- After calendar event creation
    cancellation_reason TEXT,
    cancelled_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
```

## Common Queries

### Find user by username

```sql
SELECT * FROM users WHERE username = ?
```

### Get event type by slug

```sql
SELECT * FROM event_types
WHERE user_id = ? AND slug = ? AND is_active = 1
```

### Get availability rules

```sql
SELECT * FROM availability_rules
WHERE user_id = ?
ORDER BY day_of_week, start_time
```

### Create booking

Actual `createBooking()` in db.ts omits `created_at`/`updated_at` (SQL defaults)
and includes `google_event_id`:

```sql
INSERT INTO bookings (
    id, user_id, event_type_id, guest_name, guest_email,
    guest_notes, start_time, end_time, timezone, status, google_event_id
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
```

### Get recent bookings

```sql
SELECT b.*, et.name as event_name
FROM bookings b
JOIN event_types et ON b.event_type_id = et.id
WHERE b.user_id = ?
ORDER BY b.start_time DESC
LIMIT 10
```

## Wrangler Commands

```bash
# Local development
npx wrangler d1 execute gcal-scheduler --file=./migrations/FILE.sql --local
npx wrangler d1 execute gcal-scheduler --command="SELECT * FROM users" --local

# Production
npx wrangler d1 execute gcal-scheduler --file=./migrations/FILE.sql --remote
npx wrangler d1 execute gcal-scheduler --command="SELECT * FROM users" --remote
```

## ID Generation

All IDs use `crypto.randomUUID()`:

```typescript
const bookingId = crypto.randomUUID();
// Example: "550e8400-e29b-41d4-a716-446655440000"
```

## Timestamps

All timestamps are Unix milliseconds (INTEGER):

```typescript
const now = Date.now();  // e.g., 1706644800000
```

To query by date:

```sql
-- Bookings today
SELECT * FROM bookings
WHERE start_time >= ? AND start_time < ?
-- Pass: startOfDay.getTime(), endOfDay.getTime()
```
