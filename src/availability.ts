/**
 * Availability calculation
 * Given busy times and availability rules, return free slots.
 *
 * Timezone model:
 * - Availability rules ("09:00"-"17:00" for day_of_week N) are wall-clock times
 *   in the calendar OWNER's IANA timezone (users.timezone, e.g. America/Denver).
 * - Cloudflare Workers run with UTC as the process-local timezone, so local Date
 *   methods (setHours/getDay/...) must never be used for owner-day math.
 * - All zone-sensitive computation goes through the Intl-based helpers below.
 *   Slots themselves remain epoch-based ISO strings in `start`/`end`.
 */

export interface AvailabilityRule {
  dayOfWeek: number; // 0 = Sunday, 6 = Saturday
  startTime: string; // "09:00"
  endTime: string;   // "17:00"
}

export interface BusySlot {
  start: string; // ISO timestamp
  end: string;
}

export interface AvailableSlot {
  start: string; // ISO timestamp
  end: string;
  startTime: string; // "9:00 AM" (owner timezone)
  date: string; // "Monday, January 29" (owner timezone)
}

/**
 * Mock availability rules (hardcoded for now)
 * Mon-Fri, 9am-5pm
 */
export const DEFAULT_AVAILABILITY: AvailabilityRule[] = [
  { dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }, // Monday
  { dayOfWeek: 2, startTime: '09:00', endTime: '17:00' }, // Tuesday
  { dayOfWeek: 3, startTime: '09:00', endTime: '17:00' }, // Wednesday
  { dayOfWeek: 4, startTime: '09:00', endTime: '17:00' }, // Thursday
  { dayOfWeek: 5, startTime: '09:00', endTime: '17:00' }, // Friday
];

// ---------------------------------------------------------------------------
// Zoned time helpers (no external deps; Workers support Intl with timeZone).
//
// Approach:
// - UTC instant + tz -> wall clock: Intl.DateTimeFormat.formatToParts with
//   hourCycle 'h23' gives the calendar fields as seen in that timezone.
// - Wall clock in tz -> UTC instant: there is no direct API, so we derive the
//   offset iteratively. Start by pretending the wall time IS UTC, ask Intl what
//   wall time that instant shows in the target tz, and shift by the difference.
//   One repeat converges across DST boundaries (the offset at the corrected
//   instant can differ from the offset at the first guess). Nonexistent wall
//   times in the spring-forward gap resolve to a nearby real instant.
// ---------------------------------------------------------------------------

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  weekday: number; // 0 = Sunday .. 6 = Saturday
  hour: number; // 0-23
  minute: number;
}

const WEEKDAY_ABBREVS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/**
 * Calendar fields of a UTC instant as seen in the given IANA timezone.
 */
export function getZonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = getPartsFormatter(timeZone).formatToParts(instant);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: WEEKDAY_ABBREVS.indexOf(map.weekday),
    hour: Number(map.hour) % 24, // guard against ICU "24" quirk at midnight
    minute: Number(map.minute),
  };
}

/**
 * UTC instant for a wall-clock time in the given IANA timezone.
 * Overflowing day values (e.g. day = 32) normalize like Date.UTC does.
 */
export function zonedTimeToUtc(
  year: number,
  month: number, // 1-12
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let utc = desired;
  // Two iterations: the first applies the offset measured at the naive guess,
  // the second corrects it if the guess landed across a DST transition.
  for (let i = 0; i < 2; i++) {
    const p = getZonedParts(new Date(utc), timeZone);
    const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    utc += desired - wallAsUtc;
  }
  return new Date(utc);
}

/**
 * Days since epoch for a calendar date (pure calendar math, tz-independent).
 */
export function calendarDayNumber(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

const SLOT_STRIDE_MS = 30 * 60 * 1000;

/**
 * Calculate available time slots.
 *
 * @param timezone IANA timezone of the calendar owner. Day-of-week matching,
 *   rule window anchoring, past filtering, and formatted strings are all
 *   computed in this timezone. Defaults to 'UTC' to preserve legacy call sites.
 */
export function calculateAvailableSlots(
  busySlots: BusySlot[],
  rules: AvailabilityRule[],
  durationMinutes: number,
  daysAhead: number = 7,
  timezone: string = 'UTC',
  // Slots whose start is up to pastGraceMs in the past are still returned.
  // POST /api/book uses this so a slot that began between page load and form
  // submit doesn't 409; display paths leave it 0.
  pastGraceMs: number = 0
): AvailableSlot[] {
  const slots: AvailableSlot[] = [];
  const now = new Date();
  const nowMs = now.getTime();
  const today = getZonedParts(now, timezone);

  const busyRanges = busySlots.map((busy) => ({
    start: new Date(busy.start).getTime(),
    end: new Date(busy.end).getTime(),
  }));

  // Generate slots for next N owner-timezone days (day 0 = "today" in tz)
  for (let i = 0; i < daysAhead; i++) {
    // Pure calendar arithmetic: normalize (today + i days) via Date.UTC.
    // The weekday of a calendar date is timezone-independent.
    const dayDate = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    const year = dayDate.getUTCFullYear();
    const month = dayDate.getUTCMonth() + 1;
    const day = dayDate.getUTCDate();
    const dayOfWeek = dayDate.getUTCDay();

    // A day may have multiple rules (split availability, e.g. 09:00-12:00 and
    // 13:00-17:00) — honor every block, deduping overlapping rule windows.
    const dayRules = rules.filter((r) => r.dayOfWeek === dayOfWeek);
    if (dayRules.length === 0) continue; // No availability this day

    const seenStarts = new Set<number>();
    for (const rule of dayRules) {
      const [startHour, startMin] = rule.startTime.split(':').map(Number);
      const [endHour, endMin] = rule.endTime.split(':').map(Number);

      // Anchor the rule window at owner-timezone wall-clock times.
      const dayStartMs = zonedTimeToUtc(year, month, day, startHour, startMin, timezone).getTime();
      const dayEndMs = zonedTimeToUtc(year, month, day, endHour, endMin, timezone).getTime();

      // Generate 30-minute-stride slots within the window.
      for (let slotStart = dayStartMs; slotStart < dayEndMs; slotStart += SLOT_STRIDE_MS) {
        const slotEnd = slotStart + durationMinutes * 60 * 1000;
        if (slotEnd > dayEndMs) break;

        // Skip if in the past (allowing the caller's grace window)
        if (slotStart < nowMs - pastGraceMs) continue;

        if (seenStarts.has(slotStart)) continue;

        // Check if slot overlaps with any busy time
        const isBusy = busyRanges.some(
          (busy) => slotStart < busy.end && slotEnd > busy.start
        );
        if (isBusy) continue;

        seenStarts.add(slotStart);
        const startDate = new Date(slotStart);
        slots.push({
          start: startDate.toISOString(),
          end: new Date(slotEnd).toISOString(),
          startTime: formatTime(startDate, timezone),
          date: formatDate(startDate, timezone),
        });
      }
    }
  }

  return slots;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function formatTime(instant: Date, timeZone: string): string {
  const { hour, minute } = getZonedParts(instant, timeZone);
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const displayHours = hour % 12 || 12;
  return `${displayHours}:${minute.toString().padStart(2, '0')} ${ampm}`;
}

function formatDate(instant: Date, timeZone: string): string {
  const { weekday, month, day } = getZonedParts(instant, timeZone);
  return `${DAY_NAMES[weekday]}, ${MONTH_NAMES[month - 1]} ${day}`;
}
