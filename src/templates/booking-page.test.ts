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

describe('bookingPage stylesheet colors', () => {
  const html = bookingPage({ user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' });
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  // Drop the :root block so only the rules that use the variables remain.
  const rules = css.replace(/:root\s*{[^}]*}/, '');

  it('has no accent, text, surface or border literal outside :root', () => {
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
    expect(rules).not.toMatch(/rgba\((16|24)\b/);
    expect(rules).not.toMatch(/:\s*white\b/);
  });

  it('keeps the old default accent text white', () => {
    expect(css).toContain('--color-accent-text: #ffffff;');
  });
});

describe('bookingPage theme', () => {
  const params = { user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' };

  it('renders the same HTML for an empty theme and no theme', () => {
    expect(bookingPage({ ...params, theme: {} })).toBe(bookingPage(params));
  });

  it('appends overrides inside the style block and carries the theme in the redirect', () => {
    const html = bookingPage({ ...params, theme: { accent: 'ff6b6b', bg: 'f6f3ec' } });
    const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    expect(style.lastIndexOf('--color-accent: #ff6b6b;')).toBeGreaterThan(style.indexOf('--color-accent: #10b981;'));
    expect(html).toContain("result.bookingId + \"&accent=ff6b6b&bg=f6f3ec\";");
    expect(html).not.toContain('location.search');
  });
});

describe('bookingPage back link in an iframe', () => {
  const html = bookingPage({ user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' });

  it('marks the document as embedded before the body renders', () => {
    const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
    expect(head).toContain("if (window.parent !== window) document.documentElement.classList.add('is-embedded');");
  });

  it('hides the back link when embedded and keeps it in the markup', () => {
    expect(html).toContain('.is-embedded .back-link { display: none !important; }');
    expect(html).toContain('<a href="/" class="back-link">');
  });
});

describe('bookingPage weekend columns', () => {
  const base = { user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' };
  const withWeekends = bookingPage(base);
  const noWeekends = bookingPage({ ...base, hideWeekends: true });

  it('shows seven weekday headers by default', () => {
    expect(withWeekends.match(/<div class="weekday">/g)).toHaveLength(7);
    expect(withWeekends).toContain('<div class="calendar-grid" id="calendar-grid">');
    expect(withWeekends).toContain('const HIDE_WEEKENDS = false;');
  });

  it('shows five weekday headers and a five-column grid without weekends', () => {
    expect(noWeekends.match(/<div class="weekday">/g)).toHaveLength(5);
    expect(noWeekends).toContain('<div class="calendar-grid no-weekends" id="calendar-grid">');
    expect(noWeekends).toContain('const HIDE_WEEKENDS = true;');
    expect(noWeekends).toContain('.calendar-grid.no-weekends');
  });

  it('runs the tested grid function in the client script', () => {
    expect(withWeekends).toContain('const calendarCells = ');
    expect(withWeekends).toContain('calendarCells(year, month, HIDE_WEEKENDS)');
  });
});

describe('bookingPage step flow in the stacked layout', () => {
  const html = bookingPage({ user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' });
  const fn = (name: string, next: string) =>
    html.slice(html.indexOf('function ' + name), html.indexOf('function ' + next));

  it('has a change-date button before the slots', () => {
    const button = html.indexOf('id="change-date"');
    expect(button).toBeGreaterThan(-1);
    expect(button).toBeLessThan(html.indexOf('id="slots-container"'));
    expect(html).toContain('onclick="showDatePicker()"');
  });

  it('shows one step at a time only at 1024px and below', () => {
    const start = html.indexOf('/* Step flow */');
    const block = html.slice(start, html.indexOf('/* End step flow */'));
    expect(block).toContain('@media (max-width: 1024px)');
    expect(block).toContain('.booking-interface:not(.step-times) .slots-section');
    expect(block).toContain('.booking-interface.step-times .calendar-section');
    expect(block).toContain('.booking-interface.step-times .change-date');
  });

  it('hides the change-date button outside the stacked layout', () => {
    expect(html).toMatch(/\.change-date \{[^}]*display: none;/);
  });

  it('moves to the times step when a date is selected', () => {
    expect(fn('selectDate', 'showDatePicker')).toContain("classList.add('step-times')");
  });

  it('returns to the date picker and keeps the selected date', () => {
    const body = fn('showDatePicker', 'renderTimeSlots');
    expect(body).toContain("classList.remove('step-times')");
    expect(body).not.toContain('selectedDate = null');
  });
});

describe('bookingPage details step when embedded', () => {
  const html = bookingPage({ user, eventType, username: 'kevin', event: 'partner-call', slotsData: '[]' });
  const css = html.slice(html.indexOf('/* Embedded details step */'), html.indexOf('/* End embedded details step */'));
  const fn = (name: string, next: string) =>
    html.slice(html.indexOf('function ' + name), html.indexOf('function ' + next));

  it('reads the embedded class in the client script', () => {
    expect(html).toContain("const IS_EMBEDDED = document.documentElement.classList.contains('is-embedded');");
  });

  it('puts the form in normal flow inside a frame', () => {
    expect(css).toMatch(/\.is-embedded \.modal-backdrop\.active \{[^}]*position: static;[^}]*background: none;[^}]*backdrop-filter: none;/);
    expect(css).toMatch(/\.is-embedded \.booking-modal \{[^}]*max-height: none;[^}]*overflow: visible;[^}]*animation: fadeIn/);
  });

  it('hides the booking interface and the close button during the details step', () => {
    expect(css).toMatch(/\.is-embedded\.step-details #booking-interface \{\s*display: none;/);
    expect(css).toMatch(/\.is-embedded \.modal-close \{\s*display: none;/);
    expect(css).toMatch(/\.is-embedded \.change-time \{\s*display: inline-flex;/);
  });

  it('places the form in the container, after the booking interface', () => {
    const backdrop = html.indexOf('id="modal-backdrop"');
    expect(backdrop).toBeGreaterThan(html.indexOf('id="booking-interface"'));
    // The container closes after the modal, so no other </div> follows the form.
    const tail = html.slice(html.indexOf('</form>'), html.indexOf('<script>', html.indexOf('</form>')));
    expect(tail.match(/<\/div>/g)).toHaveLength(3);
  });

  it('has a change-time button at the top of the form that returns to the times', () => {
    const button = html.indexOf('id="change-time"');
    expect(button).toBeGreaterThan(html.indexOf('id="modal-backdrop"'));
    expect(button).toBeLessThan(html.indexOf('class="modal-title"'));
    expect(html).toContain('class="change-date change-time" id="change-time" onclick="closeModal()"');
  });

  it('scrolls the form into view without a jump and keeps the body scroll', () => {
    const body = fn('openModal', 'closeModal');
    const embedded = body.slice(body.indexOf('if (IS_EMBEDDED)'), body.indexOf('return;'));
    expect(embedded).toContain("classList.add('step-details')");
    // The footer scrolls first, so the top of the form wins on a short screen.
    expect(embedded).toContain("['.modal-footer', '.modal-header'].forEach(");
    expect(embedded).toContain("scrollIntoView({ block: 'nearest', behavior: 'instant' })");
    expect(embedded).toContain('focus({ preventScroll: true })');
    expect(embedded).not.toContain("overflow = 'hidden'");
    // Standalone keeps the old focus and scroll lock.
    expect(body.slice(body.indexOf('return;'))).toContain("document.getElementById('name').focus();");
    expect(body.slice(body.indexOf('return;'))).toContain("document.body.style.overflow = 'hidden';");
  });

  it('keeps the typed values when it returns to the times, and resets standalone', () => {
    const body = fn('closeModal', 'closeModalOnBackdrop');
    const embedded = body.slice(body.indexOf('if (IS_EMBEDDED)'), body.indexOf('return;'));
    expect(embedded).toContain("classList.remove('step-details')");
    expect(embedded).not.toContain('reset()');
    expect(body.slice(body.indexOf('return;'))).toContain("getElementById('booking-form').reset();");
  });

  it('ignores backdrop clicks when embedded', () => {
    expect(fn('closeModalOnBackdrop', 'cancelBooking')).toContain('if (IS_EMBEDDED) return;');
  });
});
