-- Edge-Cal D1 Database Schema
-- Self-hosted scheduling application
-- SQLite syntax for Cloudflare D1

-- =============================================================================
-- USERS TABLE
-- =============================================================================
-- Stores calendar owners who receive bookings
-- Each deployment typically has ONE owner, optionally multiple team members
CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    full_name TEXT,
    timezone TEXT NOT NULL DEFAULT 'America/New_York',
    role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('owner', 'member')),
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer))
);

CREATE INDEX idx_users_username ON users(username);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);

-- =============================================================================
-- CALENDAR CONNECTIONS TABLE
-- =============================================================================
-- Stores Google OAuth refresh tokens (moved from KV for durability)
-- Access tokens remain in KV for fast reads (1hr TTL)
CREATE TABLE calendar_connections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL DEFAULT 'google' CHECK(provider IN ('google')),
    refresh_token TEXT NOT NULL,
    calendar_id TEXT NOT NULL DEFAULT 'primary',
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_calendar_connections_user_id ON calendar_connections(user_id);

-- =============================================================================
-- EVENT TYPES TABLE
-- =============================================================================
-- Booking types (e.g., "30min meeting", "1hr consult")
CREATE TABLE event_types (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    slug TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, slug)
);

CREATE INDEX idx_event_types_user_id ON event_types(user_id);
CREATE INDEX idx_event_types_slug ON event_types(user_id, slug);
CREATE INDEX idx_event_types_active ON event_types(is_active);

-- =============================================================================
-- AVAILABILITY RULES TABLE
-- =============================================================================
-- When users are available (replaces DEFAULT_AVAILABILITY constant)
-- day_of_week: 0=Sunday, 1=Monday, ..., 6=Saturday
CREATE TABLE availability_rules (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    day_of_week INTEGER NOT NULL CHECK(day_of_week >= 0 AND day_of_week <= 6),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_availability_user_id ON availability_rules(user_id);
CREATE INDEX idx_availability_day ON availability_rules(user_id, day_of_week);

-- =============================================================================
-- BOOKINGS TABLE
-- =============================================================================
-- Confirmed appointments
CREATE TABLE bookings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    event_type_id TEXT NOT NULL,
    guest_name TEXT NOT NULL,
    guest_email TEXT NOT NULL,
    guest_notes TEXT,
    start_time INTEGER NOT NULL,
    end_time INTEGER NOT NULL,
    timezone TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed', 'cancelled', 'completed')),
    google_event_id TEXT,
    cancellation_reason TEXT,
    cancelled_at INTEGER,
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    updated_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (event_type_id) REFERENCES event_types(id) ON DELETE CASCADE
);

CREATE INDEX idx_bookings_user_id ON bookings(user_id);
CREATE INDEX idx_bookings_guest_email ON bookings(guest_email);
CREATE INDEX idx_bookings_start_time ON bookings(start_time);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_google_event_id ON bookings(google_event_id);

-- =============================================================================
-- INVITATIONS TABLE (for multi-user support)
-- =============================================================================
-- Stores invitation tokens for onboarding team members
CREATE TABLE invitations (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    invited_by TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'expired')),
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL DEFAULT (cast(strftime('%s', 'now') * 1000 as integer)),
    FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX idx_invitations_token ON invitations(token);
CREATE INDEX idx_invitations_email ON invitations(email, status);
CREATE INDEX idx_invitations_status ON invitations(status);
