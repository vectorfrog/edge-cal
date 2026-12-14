/**
 * Public booking routes: booking page, booking API, confirmation page.
 */

import { Hono } from 'hono';
import type { Env } from '../types';
import { getValidAccessToken } from '../oauth';
import { getFreeBusy, createCalendarEvent } from '../calendar';
import {
  calculateAvailableSlots,
  DEFAULT_AVAILABILITY,
  type AvailableSlot,
  type BusySlot,
} from '../availability';
import {
  getUserByUsername,
  getEventType,
  getAvailabilityRules,
  createBooking,
  hasBookingConflict,
  updateGoogleEventId,
  type User,
  type EventType,
} from '../db';
import { applySlotLimits } from '../slot-limiting';
import { escapeHtml } from '../html';
import { sendConfirmationEmail, isValidTimezone } from '../email';
import { bookingPage } from '../templates/booking-page';
import { confirmationPage } from '../templates/confirmation';
import { parseTheme } from '../theme';
import { parseHideWeekends } from '../calendar-grid';

const router = new Hono<{ Bindings: Env }>();

const MAX_NAME_LENGTH = 200;
const MAX_EMAIL_LENGTH = 254;
const MAX_NOTES_LENGTH = 2000;
// Pragmatic email shape check: one @, no whitespace, dotted domain.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Recompute the bookable slot set for an event type, in the owner's timezone.
 * Shared by the booking page (display) and the booking API (validation).
 */
async function computeAvailability(
  env: Env,
  user: User,
  eventType: EventType,
  accessToken: string,
  pastGraceMs = 0
): Promise<{ busySlots: BusySlot[]; availableSlots: AvailableSlot[] }> {
  const daysAhead = eventType.days_forward_limit || 14;
  const timeMin = new Date(Date.now() - pastGraceMs).toISOString();
  const timeMax = new Date(
    Date.now() + daysAhead * 24 * 60 * 60 * 1000
  ).toISOString();

  // freeBusy and availability rules are independent — fetch in parallel.
  const [freeBusyResult, dbAvailabilityRules] = await Promise.all([
    getFreeBusy(accessToken, 'primary', timeMin, timeMax),
    getAvailabilityRules(env.DB, user.id),
  ]);

  const busySlots = freeBusyResult.data.calendars.primary?.busy || [];

  const availabilityRules = dbAvailabilityRules.map((rule) => ({
    dayOfWeek: rule.day_of_week,
    startTime: rule.start_time,
    endTime: rule.end_time,
  }));

  const availableSlots = calculateAvailableSlots(
    busySlots,
    availabilityRules.length > 0 ? availabilityRules : DEFAULT_AVAILABILITY,
    eventType.duration_minutes,
    daysAhead,
    user.timezone,
    pastGraceMs
  );

  return { busySlots, availableSlots };
}

// A slot that started between page load and form submit should still book:
// accept starts up to this far in the past during POST validation.
const BOOKING_PAST_GRACE_MS = 10 * 60 * 1000;

// Booking Page: Show available slots
router.get('/book/:username/:event', async (c) => {
  const { username, event } = c.req.param();

  // Lookup user from database
  const user = await getUserByUsername(c.env.DB, username);
  if (!user) {
    return c.html(`
      <!DOCTYPE html>
      <html>
        <head><title>User Not Found</title></head>
        <body>
          <h1>User not found</h1>
          <p>The user "${escapeHtml(username)}" does not exist.</p>
        </body>
      </html>
    `, 404);
  }

  // Lookup event type from database
  const eventType = await getEventType(c.env.DB, user.id, event);
  if (!eventType) {
    return c.html(`
      <!DOCTYPE html>
      <html>
        <head><title>Event Type Not Found</title></head>
        <body>
          <h1>Event type not found</h1>
          <p>The event type "${escapeHtml(event)}" does not exist for ${escapeHtml(username)}.</p>
        </body>
      </html>
    `, 404);
  }

  const accessToken = await getValidAccessToken(c.env, user.id);

  if (!accessToken) {
    return c.html(`
      <!DOCTYPE html>
      <html>
        <head><title>Not Configured</title></head>
        <body>
          <h1>Calendar not connected</h1>
          <p>The calendar owner needs to connect their Google Calendar.</p>
          <p><a href="/admin/auth/start">Connect Calendar</a></p>
        </body>
      </html>
    `, 503);
  }

  try {
    const { busySlots, availableSlots } = await computeAvailability(
      c.env,
      user,
      eventType,
      accessToken
    );

    // Apply slot limiting based on event type settings (display-only scarcity)
    const limitedSlots = applySlotLimits(
      availableSlots,
      busySlots,
      {
        days_forward_limit: eventType.days_forward_limit || 14,
        max_days_per_week: eventType.max_days_per_week,
        max_slots_per_day: eventType.max_slots_per_day,
      },
      new Date(),
      user.timezone
    );

    // Prepare slots data for the embedded <script>. Escaping '<' prevents
    // '</script>' breakout; escapeHtml would corrupt the JSON here.
    const slotsData = JSON.stringify(limitedSlots).replace(/</g, '\\u003c');

    return c.html(bookingPage({
        user,
        eventType,
        username,
        event,
        slotsData,
        // Validated here, so the template never sees a raw query value.
        theme: parseTheme(c.req.query()),
        hideWeekends: parseHideWeekends(c.req.query()),
      }));
  } catch (error) {
    console.error(
      JSON.stringify({
        msg: 'booking_page_error',
        username,
        event,
        error: String(error),
      })
    );
    return c.html(`
      <!DOCTYPE html>
      <html>
        <head><title>Error</title></head>
        <body>
          <h1>Error loading calendar</h1>
          <p>Unable to load availability right now. Please try again later.</p>
        </body>
      </html>
    `, 500);
  }
});

// API: Create booking
router.post('/api/book', async (c) => {
  try {
    let body: Record<string, unknown>;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ success: false, error: 'Invalid JSON body' }, 400);
    }
    if (typeof body !== 'object' || body === null) {
      return c.json({ success: false, error: 'Invalid JSON body' }, 400);
    }

    // --- Field presence / type / length validation (never trust the client) ---
    const { username, event, start, name, email, notes } = body;
    // Optional guest zone, used only to format the email. Bad values are ignored.
    const guestTimezone = isValidTimezone(body.timezone) ? body.timezone : null;

    if (typeof username !== 'string' || username.length === 0) {
      return c.json({ success: false, error: 'Missing or invalid username' }, 400);
    }
    if (typeof event !== 'string' || event.length === 0) {
      return c.json({ success: false, error: 'Missing or invalid event' }, 400);
    }
    if (
      typeof name !== 'string' ||
      name.trim().length < 1 ||
      name.length > MAX_NAME_LENGTH
    ) {
      return c.json(
        { success: false, error: 'Name is required (1-200 characters)' },
        400
      );
    }
    if (
      typeof email !== 'string' ||
      email.length > MAX_EMAIL_LENGTH ||
      !EMAIL_REGEX.test(email)
    ) {
      return c.json(
        { success: false, error: 'A valid email address is required' },
        400
      );
    }
    if (
      notes !== undefined &&
      notes !== null &&
      (typeof notes !== 'string' || notes.length > MAX_NOTES_LENGTH)
    ) {
      return c.json(
        { success: false, error: 'Notes must be a string of 2000 characters or fewer' },
        400
      );
    }
    const startMs = typeof start === 'string' ? Date.parse(start) : NaN;
    if (!Number.isFinite(startMs)) {
      return c.json({ success: false, error: 'Missing or invalid start time' }, 400);
    }

    const guestName = name.trim();
    const guestNotes = typeof notes === 'string' && notes.length > 0 ? notes : null;

    // --- Load user + active event type ---
    const user = await getUserByUsername(c.env.DB, username);
    if (!user) {
      return c.json({ success: false, error: 'User not found' }, 404);
    }

    const eventType = await getEventType(c.env.DB, user.id, event);
    if (!eventType) {
      return c.json({ success: false, error: 'Event type not found' }, 404);
    }

    const accessToken = await getValidAccessToken(c.env, user.id);
    if (!accessToken) {
      return c.json({ success: false, error: 'Calendar not connected' }, 503);
    }

    // --- Recompute the valid slot set server-side ---
    // The submitted start must exactly match a slot we would offer right now.
    // We validate against the FULL valid set (pre-applySlotLimits): the display
    // limiter is a cosmetic scarcity feature and its random sampling cannot be
    // reproduced server-side, so any genuinely free slot is accepted.
    const { availableSlots } = await computeAvailability(
      c.env,
      user,
      eventType,
      accessToken,
      BOOKING_PAST_GRACE_MS
    );

    const isValidSlot = availableSlots.some(
      (slot) => Date.parse(slot.start) === startMs
    );
    if (!isValidSlot) {
      return c.json({ success: false, error: 'Slot no longer available' }, 409);
    }

    // The client's `end` is ignored entirely — derive it from the event type.
    const endMs = startMs + eventType.duration_minutes * 60_000;

    // --- Conflict check before insert ---
    // D1 has no cross-statement transactions here, so check-then-insert is a
    // race. Accepted residual risk: with the composite index
    // (idx_bookings_user_start_time) both statements are fast, and a losing
    // double-book needs two guests submitting the same slot near-simultaneously.
    const conflict = await hasBookingConflict(c.env.DB, user.id, startMs, endMs);
    if (conflict) {
      return c.json({ success: false, error: 'Slot no longer available' }, 409);
    }

    const bookingId = crypto.randomUUID();

    // Insert the booking BEFORE creating the calendar event: sendUpdates=all
    // emails the guest an invite, so an event without a booking row would be a
    // ghost meeting we can never manage. If the insert fails, no invite goes
    // out; if the event fails afterwards, the booking survives with
    // google_event_id null and the error is logged loudly.
    const booking = await createBooking(c.env.DB, {
      id: bookingId,
      user_id: user.id,
      event_type_id: eventType.id,
      guest_name: guestName,
      guest_email: email,
      guest_notes: guestNotes,
      start_time: startMs,
      end_time: endMs,
      timezone: user.timezone,
      status: 'confirmed',
      google_event_id: null,
    });

    // Sender comes from the event type row only, never from the request.
    // Without a key or a domain, Google sends the invite as before.
    const useResend = Boolean(c.env.RESEND_API_KEY && eventType.sender_domain);
    const description = guestNotes || `Meeting booked via ${user.username}'s calendar`;

    try {
      const calendarEvent = await createCalendarEvent(
        accessToken,
        'primary',
        {
          summary: `${eventType.name} with ${guestName}`,
          // Without an attendee, Google cannot show the guest, so list them here.
          description: useResend
            ? `Guest: ${guestName} <${email}>\n\n${description}`
            : description,
          start: {
            dateTime: new Date(startMs).toISOString(),
            timeZone: user.timezone,
          },
          end: {
            dateTime: new Date(endMs).toISOString(),
            timeZone: user.timezone,
          },
          // An attendee would add the event to a Google-account guest's
          // calendar with the owner's Gmail as organizer.
          ...(useResend ? {} : { attendees: [{ email, displayName: guestName }] }),
        },
        useResend ? 'none' : 'all'
      );
      await updateGoogleEventId(c.env.DB, bookingId, calendarEvent.eventId);
    } catch (err) {
      console.error(
        JSON.stringify({
          msg: 'calendar_event_failed',
          bookingId,
          error: String(err),
        })
      );
    }

    if (useResend) {
      // A mail failure must not undo a booking that already exists.
      try {
        await sendConfirmationEmail(c.env, {
          bookingId,
          senderDomain: eventType.sender_domain as string,
          senderName: user.full_name || user.username,
          eventTypeName: eventType.name,
          startMs,
          endMs,
          durationMinutes: eventType.duration_minutes,
          guestName,
          guestEmail: email,
          guestNotes,
          ownerTimezone: user.timezone,
          guestTimezone,
        });
      } catch (err) {
        console.error(
          JSON.stringify({
            msg: 'confirmation_email_failed',
            bookingId,
            error: String(err),
          })
        );
      }
    }

    return c.json({
      success: true,
      bookingId: booking.id,
      message: 'Booking created successfully',
    });
  } catch (error) {
    console.error(
      JSON.stringify({ msg: 'booking_api_error', error: String(error) })
    );
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});

// Confirmation page
router.get('/booking/confirmed', (c) => {
  const bookingId = c.req.query('id');

  if (!bookingId || !UUID_REGEX.test(bookingId)) {
    return c.html(confirmationPage(null), 404);
  }

  return c.html(confirmationPage(bookingId, parseTheme(c.req.query())));
});

export default router;
