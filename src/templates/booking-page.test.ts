import { describe, it, expect } from 'vitest';
import { bookingPage } from './booking-page';
import type { User, EventType } from '../db';

const user: User = {
  id: 'u1', username: 'kevin', email: 'k@example.com', full_name: 'Kevin',
  timezone: 'America/Denver', role: 'owner', created_at: 0, updated_at: 0,
};
const eventType: EventType = {
  id: 'e1', user_id: 'u1', slug: 'partner-call', name: 'Partner call', description: null,
  duration_minutes: 30, is_active: 1, days_forward_limit: 30, max_days_per_week: null,
  max_slots_per_day: null, sender_domain: null, created_at: 0, updated_at: 0,
};

describe('bookingPage parent message', () => {
  const html = bookingPage({ user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' });

  it('posts edge-cal:booked to the parent before the redirect', () => {
    expect(html).toContain("type: 'edge-cal:booked'");
    expect(html.indexOf('notifyParent(selectedSlot)')).toBeLessThan(html.indexOf("'/booking/confirmed?id='"));
  });

  it('sends the event slug and duration, and no guest fields', () => {
    const fn = html.slice(html.indexOf('function notifyParent'), html.indexOf('async function submitBooking'));
    expect(fn).toContain('event: "partner-call"');
    expect(fn).toContain('durationMinutes: 30');
    expect(fn).not.toMatch(/\b(email|name|notes|guest\w*)\s*:/);
  });

  it('skips the message when the page is not in an iframe', () => {
    expect(html).toContain('if (window.parent === window) return;');
  });
});
