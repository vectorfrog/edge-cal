/**
 * Slot limiting with cluster-based batching (plans/slot-limiting/spec.md)
 *
 * Applies intelligent slot reduction based on:
 * - days_forward_limit: rolling availability window (owner-timezone days)
 * - max_days_per_week: limit which days appear, prioritizing days that already
 *   have Google Calendar bookings (busiest first), evenly distributed otherwise
 * - max_slots_per_day: limit slots per day, clustered within 2 hours of the
 *   existing booking closest to midday, or in the 10am-2pm preferred window
 *   when the day has no (timed) bookings
 *
 * All day-granular decisions (day keys, week grouping, days-forward boundary,
 * preferred windows) are made in the calendar OWNER's IANA timezone, not the
 * runtime-local timezone (Workers run in UTC).
 */

import type { AvailableSlot, BusySlot } from './availability';
import { calendarDayNumber, getZonedParts, zonedTimeToUtc } from './availability';

export interface SlotLimitConfig {
  days_forward_limit: number; // 1-90
  max_days_per_week: number | null; // 1-7 or null
  max_slots_per_day: number | null; // 1-20 or null
}

const HOUR_MS = 60 * 60 * 1000;
const CLUSTER_RADIUS_MS = 2 * HOUR_MS; // "within 2 hours of existing events"
const PREFERRED_WINDOW_START_HOUR = 10; // 10am owner time
const PREFERRED_WINDOW_END_HOUR = 14; // 2pm owner time (exclusive)

/**
 * Apply slot limiting algorithm
 *
 * Step 1: Filter slots to days_forward_limit (owner-tz calendar days; today is
 *         day 0, so days 0..limit-1 are kept)
 * Step 2: Apply max_days_per_week (if set)
 * Step 3: Apply max_slots_per_day (if set)
 *
 * @param timezone IANA timezone of the calendar owner (default 'UTC' preserves
 *   legacy call sites until routes pass users.timezone).
 * @param rng Uniform [0,1) random source. Injectable so tests can seed the
 *   within-cluster slot sampling deterministically. Defaults to Math.random.
 */
export function applySlotLimits(
  availableSlots: AvailableSlot[],
  busySlots: BusySlot[],
  config: SlotLimitConfig,
  currentDate: Date,
  timezone: string = 'UTC',
  rng: () => number = Math.random
): AvailableSlot[] {
  if (availableSlots.length === 0) {
    return [];
  }

  // Step 1: Filter by days_forward_limit
  let filteredSlots = filterByDaysForward(
    availableSlots,
    config.days_forward_limit,
    currentDate,
    timezone
  );

  // Step 2: Apply max_days_per_week (if set)
  if (config.max_days_per_week !== null) {
    filteredSlots = filterByMaxDaysPerWeek(
      filteredSlots,
      busySlots,
      config.max_days_per_week,
      timezone
    );
  }

  // Step 3: Apply max_slots_per_day (if set)
  if (config.max_slots_per_day !== null) {
    filteredSlots = filterByMaxSlotsPerDay(
      filteredSlots,
      busySlots,
      config.max_slots_per_day,
      timezone,
      rng
    );
  }

  // Sort by start time (earliest first) for display
  filteredSlots.sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());

  return filteredSlots;
}

/**
 * Days-since-epoch of the owner-timezone calendar day containing the instant.
 */
function zonedDayNumber(instant: Date, timezone: string): number {
  const p = getZonedParts(instant, timezone);
  return calendarDayNumber(p.year, p.month, p.day);
}

/**
 * Step 1: Filter slots beyond days_forward_limit.
 * Day difference is measured in owner-timezone calendar days: today is day 0
 * and days 0..daysForward-1 are kept (boundary day is excluded).
 */
function filterByDaysForward(
  slots: AvailableSlot[],
  daysForward: number,
  currentDate: Date,
  timezone: string
): AvailableSlot[] {
  const todayNumber = zonedDayNumber(currentDate, timezone);

  return slots.filter((slot) => {
    const slotDayNumber = zonedDayNumber(new Date(slot.start), timezone);
    return slotDayNumber - todayNumber < daysForward;
  });
}

/**
 * Step 2: Apply max_days_per_week limit
 *
 * Groups slots by owner-timezone week (Sun-Sat), then for each week:
 * - More busy days than the limit: keep the N busiest days
 * - Some busy days: keep all busy days, fill remaining chronologically
 * - No bookings: select N days evenly distributed across the week's
 *   available days (e.g. Mon/Wed/Fri for max=3 over Mon-Fri)
 * Each week is handled independently (spec: week boundary edge case).
 */
function filterByMaxDaysPerWeek(
  slots: AvailableSlot[],
  busySlots: BusySlot[],
  maxDaysPerWeek: number,
  timezone: string
): AvailableSlot[] {
  const weekGroups = groupSlotsByWeek(slots, timezone);

  const selectedSlots: AvailableSlot[] = [];

  for (const weekSlots of weekGroups.values()) {
    const dayGroups = groupSlotsByDay(weekSlots, timezone);
    const sortedDayKeys = Array.from(dayGroups.keys()).sort();

    // Count bookings per day
    const bookingsPerDay = new Map<string, number>();
    for (const dayKey of sortedDayKeys) {
      bookingsPerDay.set(dayKey, countBookingsOnDay(dayKey, busySlots, timezone));
    }

    // Determine which days to keep
    let selectedDays: string[];

    const daysWithBookings = Array.from(bookingsPerDay.entries())
      .filter(([, count]) => count > 0)
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => b.count - a.count || a.day.localeCompare(b.day));

    if (daysWithBookings.length >= maxDaysPerWeek) {
      // More busy days than limit: keep N busiest
      selectedDays = daysWithBookings.slice(0, maxDaysPerWeek).map((d) => d.day);
    } else if (daysWithBookings.length > 0) {
      // Some busy days: keep all busy days + fill remaining chronologically
      selectedDays = daysWithBookings.map((d) => d.day);
      const remaining = maxDaysPerWeek - selectedDays.length;
      const fillDays = sortedDayKeys.filter((day) => !selectedDays.includes(day));
      selectedDays.push(...fillDays.slice(0, remaining));
    } else {
      // No bookings: evenly distribute
      selectedDays = selectEvenlyDistributedDays(sortedDayKeys, maxDaysPerWeek);
    }

    for (const dayKey of selectedDays) {
      const daySlots = dayGroups.get(dayKey);
      if (daySlots) {
        selectedSlots.push(...daySlots);
      }
    }
  }

  return selectedSlots;
}

/**
 * Step 3: Apply max_slots_per_day limit
 *
 * For each owner-timezone day with more slots than the limit:
 * - Timed bookings exist: anchor on the booking closest to midday and keep
 *   slots within 2 hours of it (sampled via rng when the cluster is larger
 *   than the limit; topped up with the nearest remaining slots when smaller).
 * - No timed bookings (or only all-day events): same selection anchored on
 *   the 10am-2pm preferred window / noon.
 * - max_slots_per_day = 1: deterministically the single slot nearest the
 *   anchor booking or noon (spec edge case).
 */
function filterByMaxSlotsPerDay(
  slots: AvailableSlot[],
  busySlots: BusySlot[],
  maxSlotsPerDay: number,
  timezone: string,
  rng: () => number
): AvailableSlot[] {
  const dayGroups = groupSlotsByDay(slots, timezone);
  const selectedSlots: AvailableSlot[] = [];

  for (const [dayKey, daySlots] of dayGroups) {
    if (daySlots.length <= maxSlotsPerDay) {
      selectedSlots.push(...daySlots);
      continue;
    }

    const dayBookings = getTimedBookingsOnDay(dayKey, busySlots, timezone);
    const [year, month, day] = dayKey.split('-').map(Number);
    const noonMs = zonedTimeToUtc(year, month, day, 12, 0, timezone).getTime();

    let limitedSlots: AvailableSlot[];

    if (dayBookings.length > 0) {
      // Anchor: booking whose midpoint is closest to midday (owner tz)
      const anchor = dayBookings.reduce((best, booking) =>
        bookingDistanceToNoon(booking, noonMs) < bookingDistanceToNoon(best, noonMs)
          ? booking
          : best
      );
      const anchorStart = new Date(anchor.start).getTime();
      const anchorEnd = new Date(anchor.end).getTime();
      const distance = (slot: AvailableSlot): number => {
        const t = new Date(slot.start).getTime();
        if (t < anchorStart) return anchorStart - t;
        if (t > anchorEnd) return t - anchorEnd;
        return 0;
      };
      limitedSlots = selectClusteredSlots(
        daySlots,
        (slot) => distance(slot) <= CLUSTER_RADIUS_MS,
        distance,
        maxSlotsPerDay,
        rng
      );
    } else {
      // Preferred window 10am-2pm (owner tz), anchored on noon
      const distance = (slot: AvailableSlot): number =>
        Math.abs(new Date(slot.start).getTime() - noonMs);
      const inPreferredWindow = (slot: AvailableSlot): boolean => {
        const { hour } = getZonedParts(new Date(slot.start), timezone);
        return hour >= PREFERRED_WINDOW_START_HOUR && hour < PREFERRED_WINDOW_END_HOUR;
      };
      limitedSlots = selectClusteredSlots(
        daySlots,
        inPreferredWindow,
        distance,
        maxSlotsPerDay,
        rng
      );
    }

    selectedSlots.push(...limitedSlots);
  }

  return selectedSlots;
}

/**
 * Pick up to maxSlots slots for one day.
 * - maxSlots = 1: the slot nearest the anchor (deterministic, per spec)
 * - cluster larger than maxSlots: random sample within the cluster (rng seam)
 * - cluster smaller than maxSlots: whole cluster + nearest remaining slots
 */
function selectClusteredSlots(
  daySlots: AvailableSlot[],
  isInCluster: (slot: AvailableSlot) => boolean,
  distance: (slot: AvailableSlot) => number,
  maxSlots: number,
  rng: () => number
): AvailableSlot[] {
  const byDistance = [...daySlots].sort(
    (a, b) =>
      distance(a) - distance(b) ||
      new Date(a.start).getTime() - new Date(b.start).getTime()
  );

  if (maxSlots === 1) {
    return [byDistance[0]];
  }

  const cluster = daySlots.filter(isInCluster);
  if (cluster.length >= maxSlots) {
    return randomSample(cluster, maxSlots, rng);
  }

  const fill = byDistance
    .filter((slot) => !cluster.includes(slot))
    .slice(0, maxSlots - cluster.length);
  return [...cluster, ...fill];
}

/**
 * Distance from a booking's midpoint to owner-timezone noon.
 */
function bookingDistanceToNoon(booking: BusySlot, noonMs: number): number {
  const mid = (new Date(booking.start).getTime() + new Date(booking.end).getTime()) / 2;
  return Math.abs(mid - noonMs);
}

/**
 * Group slots by owner-timezone week (Sun-Sat).
 * Key is the day number of the week's Sunday.
 */
function groupSlotsByWeek(
  slots: AvailableSlot[],
  timezone: string
): Map<number, AvailableSlot[]> {
  const groups = new Map<number, AvailableSlot[]>();

  for (const slot of slots) {
    const p = getZonedParts(new Date(slot.start), timezone);
    const weekKey = calendarDayNumber(p.year, p.month, p.day) - p.weekday;

    if (!groups.has(weekKey)) {
      groups.set(weekKey, []);
    }
    groups.get(weekKey)!.push(slot);
  }

  return groups;
}

/**
 * Group slots by owner-timezone day.
 * Returns Map with key format "2026-02-03".
 */
function groupSlotsByDay(
  slots: AvailableSlot[],
  timezone: string
): Map<string, AvailableSlot[]> {
  const groups = new Map<string, AvailableSlot[]>();

  for (const slot of slots) {
    const p = getZonedParts(new Date(slot.start), timezone);
    const dayKey = `${p.year}-${p.month.toString().padStart(2, '0')}-${p.day
      .toString()
      .padStart(2, '0')}`;

    if (!groups.has(dayKey)) {
      groups.set(dayKey, []);
    }
    groups.get(dayKey)!.push(slot);
  }

  return groups;
}

/**
 * UTC bounds [start, end) of an owner-timezone calendar day ("2026-02-03").
 */
function zonedDayBounds(
  dayKey: string,
  timezone: string
): { start: number; end: number } {
  const [year, month, day] = dayKey.split('-').map(Number);
  return {
    start: zonedTimeToUtc(year, month, day, 0, 0, timezone).getTime(),
    end: zonedTimeToUtc(year, month, day + 1, 0, 0, timezone).getTime(),
  };
}

/**
 * Count bookings overlapping an owner-timezone day.
 */
function countBookingsOnDay(
  dayKey: string,
  busySlots: BusySlot[],
  timezone: string
): number {
  const bounds = zonedDayBounds(dayKey, timezone);

  return busySlots.filter((busy) => {
    const busyStart = new Date(busy.start).getTime();
    const busyEnd = new Date(busy.end).getTime();
    return busyStart < bounds.end && busyEnd > bounds.start;
  }).length;
}

/**
 * Timed bookings overlapping an owner-timezone day.
 * All-day events (owner-tz midnight to midnight) are excluded: the spec says
 * to treat them as no anchor and fall back to the preferred time window.
 */
function getTimedBookingsOnDay(
  dayKey: string,
  busySlots: BusySlot[],
  timezone: string
): BusySlot[] {
  const bounds = zonedDayBounds(dayKey, timezone);

  return busySlots.filter((busy) => {
    const busyStartDate = new Date(busy.start);
    const busyEndDate = new Date(busy.end);

    // Filter out all-day events (midnight-to-midnight in owner tz)
    const startParts = getZonedParts(busyStartDate, timezone);
    const endParts = getZonedParts(busyEndDate, timezone);
    if (
      startParts.hour === 0 &&
      startParts.minute === 0 &&
      endParts.hour === 0 &&
      endParts.minute === 0
    ) {
      return false;
    }

    return busyStartDate.getTime() < bounds.end && busyEndDate.getTime() > bounds.start;
  });
}

/**
 * Select evenly distributed days.
 * E.g. for 3 days from Mon-Fri: select Mon, Wed, Fri.
 */
function selectEvenlyDistributedDays(allDays: string[], maxDays: number): string[] {
  const sortedDays = [...allDays].sort();

  if (sortedDays.length <= maxDays) {
    return sortedDays;
  }

  if (maxDays === 1) {
    return [sortedDays[0]];
  }

  // Spread indices across the full range: i * (n-1)/(m-1), rounded.
  const selected = new Set<string>();
  for (let i = 0; i < maxDays; i++) {
    const index = Math.round((i * (sortedDays.length - 1)) / (maxDays - 1));
    selected.add(sortedDays[index]);
  }

  return Array.from(selected);
}

/**
 * Randomly sample N items from an array using the provided rng.
 * Uses Fisher-Yates shuffle (partial) for uniform distribution.
 */
function randomSample<T>(array: T[], count: number, rng: () => number): T[] {
  if (array.length <= count) {
    return array;
  }

  // Create a copy to avoid mutating the original
  const shuffled = [...array];

  // Fisher-Yates shuffle (partial - only shuffle first N elements)
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (shuffled.length - i));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  // Return first N elements (which are now random)
  return shuffled.slice(0, count);
}
