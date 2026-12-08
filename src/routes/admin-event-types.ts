/**
 * Admin dashboard and event type management routes.
 *
 * These routes are protected: requireAdmin is applied once in index.ts
 * (app.use('/admin/*', requireAdmin)) instead of per-route.
 */

import { Hono } from 'hono';
import type { Env } from '../types';
import {
  getAllEventTypes,
  getEventTypeById,
  getUserById,
  createEventType,
  updateEventType,
  deleteEventType,
} from '../db';
import { adminDashboard } from '../templates/admin-dashboard';
import { eventTypesList } from '../templates/event-types-list';
import { newEventTypeForm, editEventTypeForm } from '../templates/event-type-form';

// Lowercase hostname with at least one dot, e.g. championmetrics.com.
const SENDER_DOMAIN_REGEX = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const SENDER_DOMAIN_ERROR =
  'Sender domain must be a lowercase hostname such as example.com, or empty';

/** Empty means null. Returns undefined when the value is invalid. */
export function parseSenderDomain(raw: unknown): string | null | undefined {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value === '') return null;
  return SENDER_DOMAIN_REGEX.test(value) && value.length <= 253 ? value : undefined;
}

const router = new Hono<{
  Bindings: Env;
  Variables: { userId: string; userEmail: string };
}>();

// Admin Dashboard
router.get('/admin', async (c) => {
  const userEmail = c.get('userEmail');
  const userId = c.get('userId');

  // Build the booking-page preview link from the owner's real username and
  // their first active event type (none → the card is hidden).
  const [user, eventTypes] = await Promise.all([
    getUserById(c.env.DB, userId),
    getAllEventTypes(c.env.DB, userId),
  ]);
  const firstActive = eventTypes.find((et) => et.is_active === 1);
  const bookingUrl =
    user && firstActive ? `/book/${user.username}/${firstActive.slug}` : null;

  return c.html(adminDashboard(userEmail, bookingUrl));
});

// List all event types
router.get('/admin/event-types', async (c) => {
  const userId = c.get('userId');
  const success = c.req.query('success');
  const error = c.req.query('error');

  try {
    const eventTypes = await getAllEventTypes(c.env.DB, userId);

    return c.html(eventTypesList({ eventTypes, success, error }));
  } catch (error) {
    console.error(JSON.stringify({ msg: 'event_types_list_error', error: String(error) }));
    return c.text('Something went wrong — check the server logs', 500);
  }
});

// Show form to create new event type
router.get('/admin/event-types/new', (c) => {
  const error = c.req.query('error');

  return c.html(newEventTypeForm(error));
});

// Create new event type
router.post('/admin/event-types', async (c) => {
  const userId = c.get('userId');

  try {
    const formData = await c.req.parseBody();
    const name = String(formData.name).trim();
    const slug = String(formData.slug).trim().toLowerCase();
    const description = formData.description ? String(formData.description).trim() : null;
    const duration_minutes = parseInt(String(formData.duration_minutes), 10);
    const days_forward_limit = parseInt(String(formData.days_forward_limit || '14'), 10);
    const max_days_per_week = formData.max_days_per_week ? parseInt(String(formData.max_days_per_week), 10) : null;
    const max_slots_per_day = formData.max_slots_per_day ? parseInt(String(formData.max_slots_per_day), 10) : null;
    const sender_domain = parseSenderDomain(formData.sender_domain);

    // Validation
    if (sender_domain === undefined) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent(SENDER_DOMAIN_ERROR)}`);
    }

    if (!name) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Name is required')}`);
    }

    if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Slug must contain only lowercase letters, numbers, and hyphens')}`);
    }

    if (isNaN(duration_minutes) || duration_minutes <= 0) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Duration must be greater than 0')}`);
    }

    if (isNaN(days_forward_limit) || days_forward_limit < 1 || days_forward_limit > 90) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Days forward limit must be between 1 and 90')}`);
    }

    if (max_days_per_week !== null && (isNaN(max_days_per_week) || max_days_per_week < 1 || max_days_per_week > 7)) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Maximum days per week must be between 1 and 7')}`);
    }

    if (max_slots_per_day !== null && (isNaN(max_slots_per_day) || max_slots_per_day < 1 || max_slots_per_day > 20)) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Maximum slots per day must be between 1 and 20')}`);
    }

    // Check for slug uniqueness
    const existing = await c.env.DB
      .prepare('SELECT id FROM event_types WHERE user_id = ? AND slug = ?')
      .bind(userId, slug)
      .first();

    if (existing) {
      return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Slug already exists')}`);
    }

    // Create event type
    await createEventType(c.env.DB, {
      user_id: userId,
      name,
      slug,
      description,
      duration_minutes,
      days_forward_limit,
      max_days_per_week,
      max_slots_per_day,
      sender_domain,
    });

    return c.redirect(`/admin/event-types?success=${encodeURIComponent('Event type created successfully')}`);
  } catch (error) {
    console.error(JSON.stringify({ msg: 'event_type_create_error', error: String(error) }));
    return c.redirect(`/admin/event-types/new?error=${encodeURIComponent('Something went wrong — check the server logs')}`);
  }
});

// Show form to edit event type
router.get('/admin/event-types/:id/edit', async (c) => {
  const id = c.req.param('id');
  const error = c.req.query('error');

  try {
    const eventType = await getEventTypeById(c.env.DB, id, c.get('userId'));

    if (!eventType) {
      return c.redirect('/admin/event-types?error=' + encodeURIComponent('Event type not found'));
    }

    return c.html(editEventTypeForm(eventType, error));
  } catch (error) {
    console.error(JSON.stringify({ msg: 'event_type_edit_form_error', error: String(error) }));
    return c.redirect(`/admin/event-types?error=${encodeURIComponent('Something went wrong — check the server logs')}`);
  }
});

// Update event type
router.post('/admin/event-types/:id', async (c) => {
  const id = c.req.param('id');
  const userId = c.get('userId');

  try {
    const formData = await c.req.parseBody();
    const name = String(formData.name).trim();
    const slug = String(formData.slug).trim().toLowerCase();
    const description = formData.description ? String(formData.description).trim() : null;
    const duration_minutes = parseInt(String(formData.duration_minutes), 10);
    const is_active = parseInt(String(formData.is_active), 10);

    // Absent fields must leave stored values unchanged — a partial form
    // (stale cache, scripted update) must not silently reset configuration.
    if (formData.is_active !== undefined && is_active !== 0 && is_active !== 1) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Active status must be 0 or 1')}`);
    }

    const days_forward_limit = formData.days_forward_limit
      ? parseInt(String(formData.days_forward_limit), 10)
      : undefined; // absent → don't touch the stored value

    const max_days_per_week = formData.max_days_per_week
      ? parseInt(String(formData.max_days_per_week), 10)
      : null;

    const max_slots_per_day = formData.max_slots_per_day
      ? parseInt(String(formData.max_slots_per_day), 10)
      : null;

    // Absent field keeps the stored value. Present but empty clears it.
    const sender_domain =
      formData.sender_domain === undefined
        ? undefined
        : parseSenderDomain(formData.sender_domain);

    // Validation
    if (formData.sender_domain !== undefined && sender_domain === undefined) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent(SENDER_DOMAIN_ERROR)}`);
    }

    if (!name) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Name is required')}`);
    }

    if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Slug must contain only lowercase letters, numbers, and hyphens')}`);
    }

    if (isNaN(duration_minutes) || duration_minutes <= 0) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Duration must be greater than 0')}`);
    }

    // Validate days_forward_limit (1-90) when supplied
    if (days_forward_limit !== undefined && (isNaN(days_forward_limit) || days_forward_limit < 1 || days_forward_limit > 90)) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Days forward limit must be between 1 and 90')}`);
    }

    // Validate max_days_per_week (1-7 or null)
    if (max_days_per_week !== null && (isNaN(max_days_per_week) || max_days_per_week < 1 || max_days_per_week > 7)) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Maximum days per week must be between 1 and 7, or empty')}`);
    }

    // Validate max_slots_per_day (1-20 or null)
    if (max_slots_per_day !== null && (isNaN(max_slots_per_day) || max_slots_per_day < 1 || max_slots_per_day > 20)) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Maximum slots per day must be between 1 and 20, or empty')}`);
    }

    // Check for slug uniqueness (excluding current event type)
    const existing = await c.env.DB
      .prepare('SELECT id FROM event_types WHERE user_id = ? AND slug = ? AND id != ?')
      .bind(userId, slug, id)
      .first();

    if (existing) {
      return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Slug already exists')}`);
    }

    // Update event type
    const updated = await updateEventType(c.env.DB, id, userId, {
      name,
      slug,
      description,
      duration_minutes,
      // undefined fields are skipped by updateEventType (stored value kept)
      is_active: formData.is_active !== undefined ? is_active : undefined,
      days_forward_limit,
      max_days_per_week,
      max_slots_per_day,
      sender_domain,
    });

    if (!updated) {
      return c.redirect(`/admin/event-types?error=${encodeURIComponent('Event type not found')}`);
    }

    return c.redirect(`/admin/event-types?success=${encodeURIComponent('Event type updated successfully')}`);
  } catch (error) {
    console.error(JSON.stringify({ msg: 'event_type_update_error', error: String(error) }));
    return c.redirect(`/admin/event-types/${id}/edit?error=${encodeURIComponent('Something went wrong — check the server logs')}`);
  }
});

// Delete event type (permanent; deactivate via the edit form Status select instead)
router.post('/admin/event-types/:id/delete', async (c) => {
  const id = c.req.param('id');

  try {
    const deleted = await deleteEventType(c.env.DB, id, c.get('userId'));

    if (!deleted) {
      return c.redirect(`/admin/event-types?error=${encodeURIComponent('Event type not found')}`);
    }

    return c.redirect(`/admin/event-types?success=${encodeURIComponent('Event type deleted successfully')}`);
  } catch (error) {
    console.error(JSON.stringify({ msg: 'event_type_delete_error', error: String(error) }));
    return c.redirect(`/admin/event-types?error=${encodeURIComponent('Something went wrong — check the server logs')}`);
  }
});

export default router;
