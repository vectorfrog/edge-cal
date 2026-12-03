/**
 * Slot limiting with even-spread slot selection (plans/slot-limiting/spec.md)
 *
 * Applies intelligent slot reduction based on:
 * - days_forward_limit: rolling availability window (owner-timezone days)
 * - max_days_per_week: limit which days appear, prioritizing days that already
 *   have Google Calendar bookings (busiest first), evenly distributed otherwise
 * - max_slots_per_day: limit slots per day, spread evenly across the day's
 *   sorted slots (first, last, and evenly spaced between). Owner changed this
 *   from cluster-based selection on 2026-12-03.
 *
 * All day-granular decisions (day keys, week grouping, days-forward boundary)
 * are made in the calendar OWNER's IANA timezone, not the runtime-local
 * timezone (Workers run in UTC).
 */

import type { AvailableSlot, BusySlot } from './availability';
import { calendarDayNumber, getZonedParts, zonedTimeToUtc } from './availability';

export interface SlotLimitConfig {
  days_forward_limit: number; // 1-90
  max_days_per_week: number | null; // 1-7 or null
  max_slots_per_day: number | null; // 1-20 or null
}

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
 */
export function applySlotLimits(
  availableSlots: AvailableSlot[],
  busySlots: BusySlot[],
  config: SlotLimitConfig,
  currentDate: Date,
  timezone: string = 'UTC'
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
      config.max_slots_per_day,
      timezone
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
 * For each owner-timezone day with more slots than the limit, keep exactly
 * `max` slots spread evenly across that day's slots sorted by start time.
 * Output is deterministic, so the page shows the same slots on every refresh.
 */
function filterByMaxSlotsPerDay(
  slots: AvailableSlot[],
  maxSlotsPerDay: number,
  timezone: string
): AvailableSlot[] {
  const dayGroups = groupSlotsByDay(slots, timezone);
  const selectedSlots: AvailableSlot[] = [];

  for (const daySlots of dayGroups.values()) {
    selectedSlots.push(...selectSpreadSlots(daySlots, maxSlotsPerDay));
  }

  return selectedSlots;
}

/**
 * Pick min(n, max) slots spread evenly over one day's slots.
 * Indices follow i * (n-1)/(m-1), rounded. max = 1 picks the middle slot.
 *
 * Overlap choice: slots longer than the 30-min stride can overlap. If the
 * plain spread has an overlap, spread over a greedy earliest-first chain of
 * non-overlapping slots instead, but only when that chain has enough slots.
 * Otherwise keep the plain spread, so the count is always min(n, max).
 */
function selectSpreadSlots(daySlots: AvailableSlot[], max: number): AvailableSlot[] {
  const sorted = [...daySlots].sort(
    (a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
  );
  if (sorted.length <= max) {
    return sorted;
  }

  const plain = spreadByIndex(sorted, max);
  if (!hasOverlap(plain)) {
    return plain;
  }

  const chain: AvailableSlot[] = [];
  for (const candidate of sorted) {
    const last = chain[chain.length - 1];
    if (!last || new Date(candidate.start).getTime() >= new Date(last.end).getTime()) {
      chain.push(candidate);
    }
  }
  return chain.length >= max ? spreadByIndex(chain, max) : plain;
}

/**
 * Pick `count` unique, evenly spaced items from a sorted array (count < length).
 * When count >= 2, the spacing (n-1)/(count-1) is at least 1 because
 * count < n, so rounded indices never collide.
 */
function spreadByIndex<T>(items: T[], count: number): T[] {
  if (count === 1) {
    return [items[Math.floor((items.length - 1) / 2)]];
  }
  const picked: T[] = [];
  for (let i = 0; i < count; i++) {
    picked.push(items[Math.round((i * (items.length - 1)) / (count - 1))]);
  }
  return picked;
}

/** True if any slot starts before the previous slot ends (input is sorted). */
function hasOverlap(sorted: AvailableSlot[]): boolean {
  return sorted.some(
    (s, i) => i > 0 && new Date(s.start).getTime() < new Date(sorted[i - 1].end).getTime()
  );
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
