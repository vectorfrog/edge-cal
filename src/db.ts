// Database helper functions for D1
// All queries use prepared statements for SQL injection protection

import type { D1Database } from '@cloudflare/workers-types';

// =============================================================================
// TYPE DEFINITIONS
// =============================================================================

export interface User {
  id: string;
  username: string;
  email: string;
  full_name: string | null;
  timezone: string;
  role: 'owner' | 'member';
  created_at: number;
  updated_at: number;
}

export interface EventType {
  id: string;
  user_id: string;
  slug: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  is_active: number;
  days_forward_limit: number;
  max_days_per_week: number | null;
  max_slots_per_day: number | null;
  sender_domain: string | null;
  created_at: number;
  updated_at: number;
}

export interface AvailabilityRule {
  id: string;
  user_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  created_at: number;
}

export interface AvailabilityRuleInput {
  day_of_week: number;
  start_time: string;
  end_time: string;
}

export interface Booking {
  id: string;
  user_id: string;
  event_type_id: string;
  guest_name: string;
  guest_email: string;
  guest_notes: string | null;
  start_time: number;
  end_time: number;
  timezone: string;
  status: 'confirmed' | 'cancelled' | 'completed';
  google_event_id: string | null;
  cancellation_reason: string | null;
  cancelled_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface CalendarConnection {
  id: string;
  user_id: string;
  provider: string;
  refresh_token: string;
  calendar_id: string;
  created_at: number;
  updated_at: number;
}

// =============================================================================
// USER QUERIES
// =============================================================================

export async function getUserByUsername(
  db: D1Database,
  username: string
): Promise<User | null> {
  const result = await db
    .prepare('SELECT * FROM users WHERE username = ?')
    .bind(username)
    .first<User>();

  return result;
}

export async function getUserByEmail(
  db: D1Database,
  email: string
): Promise<User | null> {
  const result = await db
    .prepare('SELECT * FROM users WHERE email = ?')
    .bind(email)
    .first<User>();

  return result;
}

export async function getUserById(
  db: D1Database,
  userId: string
): Promise<User | null> {
  const result = await db
    .prepare('SELECT * FROM users WHERE id = ?')
    .bind(userId)
    .first<User>();

  return result;
}

// =============================================================================
// EVENT TYPE QUERIES
// =============================================================================

export async function getEventType(
  db: D1Database,
  userId: string,
  slug: string
): Promise<EventType | null> {
  const result = await db
    .prepare('SELECT * FROM event_types WHERE user_id = ? AND slug = ? AND is_active = 1')
    .bind(userId, slug)
    .first<EventType>();

  return result;
}

/**
 * Get all event types for a user (including inactive)
 * Used for admin dashboard to show and manage all event types
 */
export async function getAllEventTypes(
  db: D1Database,
  userId: string
): Promise<EventType[]> {
  const result = await db
    .prepare('SELECT * FROM event_types WHERE user_id = ? ORDER BY created_at')
    .bind(userId)
    .all<EventType>();

  return result.results || [];
}

/**
 * Get a single event type by ID
 * Used for editing event types in admin dashboard
 */
export async function getEventTypeById(
  db: D1Database,
  id: string,
  userId: string
): Promise<EventType | null> {
  const result = await db
    .prepare('SELECT * FROM event_types WHERE id = ? AND user_id = ?')
    .bind(id, userId)
    .first<EventType>();

  return result;
}

/**
 * Create a new event type
 * Used for creating event types in admin dashboard
 */
export async function createEventType(
  db: D1Database,
  data: {
    user_id: string;
    name: string;
    slug: string;
    description: string | null;
    duration_minutes: number;
    days_forward_limit: number;
    max_days_per_week: number | null;
    max_slots_per_day: number | null;
    sender_domain?: string | null;
  }
): Promise<EventType> {
  const id = crypto.randomUUID();
  const now = Date.now();

  await db
    .prepare(
      `INSERT INTO event_types (
        id, user_id, name, slug, description, duration_minutes,
        days_forward_limit, max_days_per_week, max_slots_per_day,
        sender_domain, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .bind(
      id,
      data.user_id,
      data.name,
      data.slug,
      data.description,
      data.duration_minutes,
      data.days_forward_limit,
      data.max_days_per_week,
      data.max_slots_per_day,
      data.sender_domain ?? null,
      now,
      now
    )
    .run();

  // Fetch and return the created event type
  const result = await db
    .prepare('SELECT * FROM event_types WHERE id = ?')
    .bind(id)
    .first<EventType>();

  if (!result) {
    throw new Error('Failed to create event type');
  }

  return result;
}

/**
 * Update an existing event type
 * Used for editing event types in admin dashboard
 */
export async function updateEventType(
  db: D1Database,
  id: string,
  userId: string,
  data: {
    name?: string;
    slug?: string;
    description?: string | null;
    duration_minutes?: number;
    is_active?: number;
    days_forward_limit?: number;
    max_days_per_week?: number | null;
    max_slots_per_day?: number | null;
    sender_domain?: string | null;
  }
): Promise<boolean> {
  const now = Date.now();

  // Build dynamic update query based on provided fields
  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  if (data.name !== undefined) {
    updates.push('name = ?');
    values.push(data.name);
  }

  if (data.slug !== undefined) {
    updates.push('slug = ?');
    values.push(data.slug);
  }

  if (data.description !== undefined) {
    updates.push('description = ?');
    values.push(data.description);
  }

  if (data.duration_minutes !== undefined) {
    updates.push('duration_minutes = ?');
    values.push(data.duration_minutes);
  }

  if (data.is_active !== undefined) {
    updates.push('is_active = ?');
    values.push(data.is_active);
  }

  if (data.days_forward_limit !== undefined) {
    updates.push('days_forward_limit = ?');
    values.push(data.days_forward_limit);
  }

  if (data.max_days_per_week !== undefined) {
    updates.push('max_days_per_week = ?');
    values.push(data.max_days_per_week);
  }

  if (data.max_slots_per_day !== undefined) {
    updates.push('max_slots_per_day = ?');
    values.push(data.max_slots_per_day);
  }

  if (data.sender_domain !== undefined) {
    updates.push('sender_domain = ?');
    values.push(data.sender_domain);
  }

  // Always update updated_at
  updates.push('updated_at = ?');
  values.push(now);

  // Add id + owner as final parameters
  values.push(id, userId);

  if (updates.length === 1) {
    // Only updated_at was added, nothing else to update
    return true;
  }

  const query = `UPDATE event_types SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`;

  const result = await db.prepare(query).bind(...values).run();

  // False when the id doesn't exist or belongs to another user
  return result.meta.changes > 0;
}

/**
 * Permanently delete an event type owned by userId.
 * Bookings rows cascade (ON DELETE CASCADE, migration 0001). This is
 * acceptable because the Google Calendar events remain, so Google freeBusy
 * still blocks those times.
 * False when the id does not exist or belongs to another user.
 */
export async function deleteEventType(
  db: D1Database,
  id: string,
  userId: string
): Promise<boolean> {
  const result = await db
    .prepare('DELETE FROM event_types WHERE id = ? AND user_id = ?')
    .bind(id, userId)
    .run();

  return result.meta.changes > 0;
}

// =============================================================================
// BOOKING CONFLICT CHECK
// =============================================================================

/**
 * True if a confirmed booking overlaps [startTime, endTime) for this user.
 * Uses idx_bookings_user_start_time (migration 0004).
 */
export async function hasBookingConflict(
  db: D1Database,
  userId: string,
  startTime: number,
  endTime: number
): Promise<boolean> {
  const result = await db
    .prepare(
      `SELECT 1 FROM bookings
       WHERE user_id = ? AND status = 'confirmed'
         AND start_time < ? AND end_time > ?
       LIMIT 1`
    )
    .bind(userId, endTime, startTime)
    .first();

  return result !== null;
}

// =============================================================================
// AVAILABILITY QUERIES
// =============================================================================

export async function getAvailabilityRules(
  db: D1Database,
  userId: string
): Promise<AvailabilityRule[]> {
  const result = await db
    .prepare('SELECT * FROM availability_rules WHERE user_id = ? ORDER BY day_of_week, start_time')
    .bind(userId)
    .all<AvailabilityRule>();

  return result.results || [];
}

/**
 * Replaces all availability rules for a user atomically
 * Deletes existing rules and inserts new ones in a single transaction
 */
export async function replaceAvailabilityRules(
  db: D1Database,
  userId: string,
  rules: AvailabilityRuleInput[]
): Promise<void> {
  // Build batch of statements for transaction
  const statements: D1PreparedStatement[] = [];

  // First: delete all existing rules
  statements.push(
    db.prepare('DELETE FROM availability_rules WHERE user_id = ?').bind(userId)
  );

  // Then: insert new rules
  const now = Date.now();
  for (const rule of rules) {
    const id = crypto.randomUUID();
    statements.push(
      db
        .prepare(
          'INSERT INTO availability_rules (id, user_id, day_of_week, start_time, end_time, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .bind(
          id,
          userId,
          rule.day_of_week,
          rule.start_time,
          rule.end_time,
          now
        )
    );
  }

  // Execute all statements in a transaction
  await db.batch(statements);
}

// =============================================================================
// BOOKING QUERIES
// =============================================================================

export async function createBooking(
  db: D1Database,
  booking: {
    id: string;
    user_id: string;
    event_type_id: string;
    guest_name: string;
    guest_email: string;
    guest_notes: string | null;
    start_time: number;
    end_time: number;
    timezone: string;
    status: string;
    google_event_id: string | null;
  }
): Promise<Booking> {
  await db
    .prepare(
      `INSERT INTO bookings (
        id, user_id, event_type_id, guest_name, guest_email, guest_notes,
        start_time, end_time, timezone, status, google_event_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      booking.id,
      booking.user_id,
      booking.event_type_id,
      booking.guest_name,
      booking.guest_email,
      booking.guest_notes,
      booking.start_time,
      booking.end_time,
      booking.timezone,
      booking.status,
      booking.google_event_id
    )
    .run();

  // Fetch and return the created booking
  const result = await db
    .prepare('SELECT * FROM bookings WHERE id = ?')
    .bind(booking.id)
    .first<Booking>();

  if (!result) {
    throw new Error('Failed to create booking');
  }

  return result;
}

export async function getBookingById(
  db: D1Database,
  bookingId: string
): Promise<Booking | null> {
  const result = await db
    .prepare('SELECT * FROM bookings WHERE id = ?')
    .bind(bookingId)
    .first<Booking>();

  return result;
}

export async function getBookingsByUser(
  db: D1Database,
  userId: string,
  limit = 50
): Promise<Booking[]> {
  const result = await db
    .prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY start_time DESC LIMIT ?')
    .bind(userId, limit)
    .all<Booking>();

  return result.results || [];
}

/**
 * Backfill the Google Calendar event id after the booking row exists.
 * (Insert-first ordering prevents ghost calendar events + invites.)
 */
export async function updateGoogleEventId(
  db: D1Database,
  bookingId: string,
  googleEventId: string
): Promise<void> {
  await db
    .prepare('UPDATE bookings SET google_event_id = ?, updated_at = ? WHERE id = ?')
    .bind(googleEventId, Date.now(), bookingId)
    .run();
}

// getBookingById / getBookingsByUser / cancelBooking are retained for the
// planned cancellation flow and admin bookings view.
export async function cancelBooking(
  db: D1Database,
  bookingId: string,
  reason: string | null = null
): Promise<void> {
  await db
    .prepare(
      `UPDATE bookings
       SET status = 'cancelled',
           cancellation_reason = ?,
           cancelled_at = ?,
           updated_at = ?
       WHERE id = ?`
    )
    .bind(reason, Date.now(), Date.now(), bookingId)
    .run();
}

// =============================================================================
// CALENDAR CONNECTION QUERIES
// =============================================================================

export async function storeRefreshToken(
  db: D1Database,
  userId: string,
  refreshToken: string,
  calendarId = 'primary'
): Promise<void> {
  const id = crypto.randomUUID();

  // Use INSERT OR REPLACE to handle updates
  await db
    .prepare(
      `INSERT INTO calendar_connections (id, user_id, provider, refresh_token, calendar_id, updated_at)
       VALUES (?, ?, 'google', ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         refresh_token = excluded.refresh_token,
         calendar_id = excluded.calendar_id,
         updated_at = excluded.updated_at`
    )
    .bind(id, userId, refreshToken, calendarId, Date.now())
    .run();
}

export async function getRefreshToken(
  db: D1Database,
  userId: string
): Promise<string | null> {
  const result = await db
    .prepare('SELECT refresh_token FROM calendar_connections WHERE user_id = ?')
    .bind(userId)
    .first<{ refresh_token: string }>();

  return result?.refresh_token || null;
}
