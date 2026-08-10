/**
 * Tests for the slot limiting algorithm (plans/slot-limiting/spec.md).
 *
 * All fixtures construct instants with EXPLICIT UTC offsets and pass an
 * explicit owner timezone, so the suite passes under any TZ environment:
 *   TZ=UTC npx vitest run src/slot-limiting.test.ts
 *   TZ=America/Denver npx vitest run src/slot-limiting.test.ts
 *
 * Denver offsets in 2026: MST (UTC-7) until 2026-03-08 02:00, then MDT (UTC-6).
 */

import { describe, it, expect } from 'vitest';
import { applySlotLimits, type SlotLimitConfig } from './slot-limiting';
import { getZonedParts, type AvailableSlot, type BusySlot } from './availability';

const TZ = 'America/Denver';

// Explicit-offset instant builders (never rely on machine-local parsing)
const mst = (date: string, time: string): string => `${date}T${time}:00-07:00`;
const mdt = (date: string, time: string): string => `${date}T${time}:00-06:00`;

const slot = (startIso: string, durationMinutes = 30): AvailableSlot => {
  const start = new Date(startIso);
  const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    // Display strings are not consulted by applySlotLimits
    startTime: '',
    date: '',
  };
};

const busy = (startIso: string, endIso: string): BusySlot => ({
  start: new Date(startIso).toISOString(),
  end: new Date(endIso).toISOString(),
});

const starts = (slots: AvailableSlot[]): string[] => slots.map((s) => s.start);

const iso = (explicitIso: string): string => new Date(explicitIso).toISOString();

/** Owner-timezone hour of a slot's start. */
const denverHour = (s: AvailableSlot): number =>
  getZonedParts(new Date(s.start), TZ).hour;

/** Owner-timezone "day" label for grouping assertions. */
const denverDay = (s: AvailableSlot): number =>
  getZonedParts(new Date(s.start), TZ).day;

/** Deterministic seeded PRNG (mulberry32). */
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const config = (overrides: Partial<SlotLimitConfig> = {}): SlotLimitConfig => ({
  days_forward_limit: 14,
  max_days_per_week: null,
  max_slots_per_day: null,
  ...overrides,
});

describe('applySlotLimits', () => {
  describe('Step 1: days_forward_limit filtering', () => {
    // Tue Feb 3 2026, 12:00 MST
    const currentDate = new Date('2026-02-03T19:00:00Z');

    it('keeps days 0..limit-1 and drops the boundary day', () => {
      const slots = [
        slot(mst('2026-02-03', '10:00')), // day 0 (today)
        slot(mst('2026-02-04', '10:00')), // day 1
        slot(mst('2026-02-05', '10:00')), // day 2
        slot(mst('2026-02-06', '10:00')), // day 3 - beyond limit
      ];

      const result = applySlotLimits(slots, [], config({ days_forward_limit: 3 }), currentDate, TZ);

      expect(starts(result)).toEqual([
        iso(mst('2026-02-03', '10:00')),
        iso(mst('2026-02-04', '10:00')),
        iso(mst('2026-02-05', '10:00')),
      ]);
    });

    it('returns all slots when within days_forward_limit', () => {
      const slots = [
        slot(mst('2026-02-03', '10:00')),
        slot(mst('2026-02-04', '10:00')),
      ];

      const result = applySlotLimits(slots, [], config(), currentDate, TZ);

      expect(result.length).toBe(2);
    });

    it('measures days in the owner timezone, not UTC days', () => {
      const slots = [
        // Feb 5 23:30 Denver = Feb 6 06:30 UTC -> owner day 2, kept
        slot(mst('2026-02-05', '23:30')),
        // Feb 6 00:30 Denver -> owner day 3, dropped
        slot(mst('2026-02-06', '00:30')),
      ];

      const result = applySlotLimits(slots, [], config({ days_forward_limit: 3 }), currentDate, TZ);

      expect(starts(result)).toEqual([iso(mst('2026-02-05', '23:30'))]);
    });

    it('anchors "today" on the owner-timezone current day', () => {
      // Feb 3 22:00 Denver, which is already Feb 4 in UTC
      const lateEvening = new Date('2026-02-04T05:00:00Z');
      const slots = [slot(mst('2026-02-04', '15:00'))]; // owner day 1

      // Owner-tz: today is still Feb 3, so a Feb 4 slot is day 1 -> dropped at limit 1
      const result = applySlotLimits(slots, [], config({ days_forward_limit: 1 }), lateEvening, TZ);
      expect(result).toEqual([]);

      // ...and kept at limit 2
      const result2 = applySlotLimits(slots, [], config({ days_forward_limit: 2 }), lateEvening, TZ);
      expect(result2.length).toBe(1);
    });

    it('works across the DST spring-forward transition', () => {
      // Sat Mar 7 2026, 13:00 MST
      const beforeDst = new Date('2026-03-07T20:00:00Z');
      const slots = [
        slot(mdt('2026-03-08', '10:00')), // Sunday (DST day), owner day 1
        slot(mdt('2026-03-09', '10:00')), // Monday, owner day 2
      ];

      const result = applySlotLimits(slots, [], config({ days_forward_limit: 2 }), beforeDst, TZ);

      expect(starts(result)).toEqual([iso(mdt('2026-03-08', '10:00'))]);
    });
  });

  describe('Step 2: max_days_per_week with no bookings', () => {
    // Mon Feb 2 2026, 08:00 MST
    const currentDate = new Date('2026-02-02T15:00:00Z');

    it('evenly distributes 3 days across Mon-Fri (Mon/Wed/Fri)', () => {
      const slots = [
        slot(mst('2026-02-02', '10:00')), // Mon
        slot(mst('2026-02-03', '10:00')), // Tue
        slot(mst('2026-02-04', '10:00')), // Wed
        slot(mst('2026-02-05', '10:00')), // Thu
        slot(mst('2026-02-06', '10:00')), // Fri
      ];

      const result = applySlotLimits(slots, [], config({ max_days_per_week: 3 }), currentDate, TZ);

      expect(starts(result)).toEqual([
        iso(mst('2026-02-02', '10:00')), // Mon
        iso(mst('2026-02-04', '10:00')), // Wed
        iso(mst('2026-02-06', '10:00')), // Fri
      ]);
    });

    it('handles max_days_per_week = 1 by picking the first day', () => {
      const slots = [
        slot(mst('2026-02-02', '10:00')), // Mon
        slot(mst('2026-02-03', '10:00')), // Tue
        slot(mst('2026-02-04', '10:00')), // Wed
      ];

      const result = applySlotLimits(slots, [], config({ max_days_per_week: 1 }), currentDate, TZ);

      expect(starts(result)).toEqual([iso(mst('2026-02-02', '10:00'))]);
    });

    it('keeps all days when the week has fewer days than the limit', () => {
      const slots = [
        slot(mst('2026-02-02', '10:00')),
        slot(mst('2026-02-03', '10:00')),
      ];

      const result = applySlotLimits(slots, [], config({ max_days_per_week: 5 }), currentDate, TZ);

      expect(result.length).toBe(2);
    });
  });

  describe('Step 2: max_days_per_week with existing bookings', () => {
    const currentDate = new Date('2026-02-02T15:00:00Z'); // Mon Feb 2

    it('keeps booked days and fills the remainder chronologically', () => {
      const slots = [
        slot(mst('2026-02-02', '10:00')), // Mon
        slot(mst('2026-02-03', '10:00')), // Tue (has booking)
        slot(mst('2026-02-04', '10:00')), // Wed
        slot(mst('2026-02-05', '10:00')), // Thu (has booking)
        slot(mst('2026-02-06', '10:00')), // Fri
      ];

      const busySlots = [
        busy(mst('2026-02-03', '14:00'), mst('2026-02-03', '15:00')), // Tue
        busy(mst('2026-02-05', '15:00'), mst('2026-02-05', '16:00')), // Thu
      ];

      const result = applySlotLimits(
        slots,
        busySlots,
        config({ max_days_per_week: 3 }),
        currentDate,
        TZ
      );

      // Tue + Thu (booked) + Mon (chronological fill), sorted by start
      expect(starts(result)).toEqual([
        iso(mst('2026-02-02', '10:00')),
        iso(mst('2026-02-03', '10:00')),
        iso(mst('2026-02-05', '10:00')),
      ]);
    });

    it('selects the busiest days when more booked days than max_days_per_week', () => {
      const slots = [
        slot(mst('2026-02-02', '10:00')), // Mon - 1 booking
        slot(mst('2026-02-03', '10:00')), // Tue - 2 bookings
        slot(mst('2026-02-04', '10:00')), // Wed - 0 bookings
        slot(mst('2026-02-05', '10:00')), // Thu - 3 bookings
        slot(mst('2026-02-06', '10:00')), // Fri - 1 booking
      ];

      const busySlots = [
        busy(mst('2026-02-02', '14:00'), mst('2026-02-02', '15:00')),
        busy(mst('2026-02-03', '14:00'), mst('2026-02-03', '15:00')),
        busy(mst('2026-02-03', '16:00'), mst('2026-02-03', '17:00')),
        busy(mst('2026-02-05', '10:30'), mst('2026-02-05', '11:00')),
        busy(mst('2026-02-05', '13:00'), mst('2026-02-05', '14:00')),
        busy(mst('2026-02-05', '16:00'), mst('2026-02-05', '17:00')),
        busy(mst('2026-02-06', '14:00'), mst('2026-02-06', '15:00')),
      ];

      const result = applySlotLimits(
        slots,
        busySlots,
        config({ max_days_per_week: 2 }),
        currentDate,
        TZ
      );

      // Thu (3 bookings) and Tue (2 bookings)
      expect(starts(result)).toEqual([
        iso(mst('2026-02-03', '10:00')),
        iso(mst('2026-02-05', '10:00')),
      ]);
    });
  });

  describe('Step 2: week grouping', () => {
    it('applies max_days_per_week independently to each Sun-Sat week', () => {
      const currentDate = new Date('2026-02-05T15:00:00Z'); // Thu Feb 5
      const slots = [
        slot(mst('2026-02-05', '10:00')), // Thu (week of Feb 1-7)
        slot(mst('2026-02-06', '10:00')), // Fri (week 1)
        slot(mst('2026-02-07', '10:00')), // Sat (week 1)
        slot(mst('2026-02-08', '10:00')), // Sun (week of Feb 8-14)
        slot(mst('2026-02-09', '10:00')), // Mon (week 2)
        slot(mst('2026-02-10', '10:00')), // Tue (week 2)
        slot(mst('2026-02-11', '10:00')), // Wed (week 2)
      ];

      const result = applySlotLimits(slots, [], config({ max_days_per_week: 2 }), currentDate, TZ);

      // Even distribution per week: week 1 [Thu,Fri,Sat] -> Thu, Sat;
      // week 2 [Sun,Mon,Tue,Wed] -> Sun, Wed
      expect(starts(result)).toEqual([
        iso(mst('2026-02-05', '10:00')),
        iso(mst('2026-02-07', '10:00')),
        iso(mst('2026-02-08', '10:00')),
        iso(mst('2026-02-11', '10:00')),
      ]);
    });

    it('groups weeks by owner-timezone days, not UTC days', () => {
      const currentDate = new Date('2026-02-02T15:00:00Z');
      const slots = [
        // Sat Feb 7 23:00 Denver = Sun Feb 8 06:00 UTC.
        // Owner-tz: last day of week 1. UTC: first day of week 2.
        slot(mst('2026-02-07', '23:00')),
        // Mon Feb 9 Denver (week 2 in both interpretations)
        slot(mst('2026-02-09', '10:00')),
      ];

      const result = applySlotLimits(slots, [], config({ max_days_per_week: 1 }), currentDate, TZ);

      // Owner-tz grouping puts the slots in different weeks, so both survive.
      // (UTC grouping would put both in the same week and drop one.)
      expect(result.length).toBe(2);
    });
  });

  describe('Step 3: max_slots_per_day with bookings', () => {
    const currentDate = new Date('2026-02-03T14:00:00Z'); // Tue Feb 3, 07:00 MST

    it('keeps only slots within 2 hours of the existing booking (seeded rng)', () => {
      const slots = [
        slot(mst('2026-02-03', '09:00')), // 5h before booking - outside cluster
        slot(mst('2026-02-03', '10:00')), // 4h before - outside
        slot(mst('2026-02-03', '11:00')), // 3h before - outside
        slot(mst('2026-02-03', '12:00')), // 2h before - in cluster
        slot(mst('2026-02-03', '13:00')), // 1h before - in cluster
        slot(mst('2026-02-03', '15:30')), // 30m after - in cluster
        slot(mst('2026-02-03', '16:00')), // 1h after - in cluster
        slot(mst('2026-02-03', '17:00')), // 2h after - in cluster
      ];

      const busySlots = [busy(mst('2026-02-03', '14:00'), mst('2026-02-03', '15:00'))];

      const result = applySlotLimits(
        slots,
        busySlots,
        config({ max_slots_per_day: 3 }),
        currentDate,
        TZ,
        mulberry32(42)
      );

      expect(result.length).toBe(3);
      // Every pick is within 2 hours of the 2pm-3pm booking (12:00-17:00 starts)
      for (const s of result) {
        expect(denverHour(s)).toBeGreaterThanOrEqual(12);
        expect(denverHour(s)).toBeLessThanOrEqual(17);
      }

      // Deterministic under the same seed
      const again = applySlotLimits(
        slots,
        busySlots,
        config({ max_slots_per_day: 3 }),
        currentDate,
        TZ,
        mulberry32(42)
      );
      expect(starts(again)).toEqual(starts(result));
    });

    it('max_slots_per_day = 1 picks the slot nearest the booking', () => {
      const slots = [
        slot(mst('2026-02-03', '09:00')),
        slot(mst('2026-02-03', '11:00')),
        slot(mst('2026-02-03', '12:00')), // 2h before booking start
        slot(mst('2026-02-03', '15:30')), // 30m after booking end - nearest
      ];

      const busySlots = [busy(mst('2026-02-03', '14:00'), mst('2026-02-03', '15:00'))];

      const result = applySlotLimits(
        slots,
        busySlots,
        config({ max_slots_per_day: 1 }),
        currentDate,
        TZ
      );

      expect(starts(result)).toEqual([iso(mst('2026-02-03', '15:30'))]);
    });

    it('clusters around the booking closest to midday when multiple bookings exist', () => {
      const slots = [
        slot(mst('2026-02-03', '09:00')),
        slot(mst('2026-02-03', '10:00')), // near morning booking only
        slot(mst('2026-02-03', '11:00')), // within 2h of 13:00 booking
        slot(mst('2026-02-03', '12:00')), // within 2h
        slot(mst('2026-02-03', '14:00')), // within 2h
        slot(mst('2026-02-03', '15:00')), // within 2h (edge: 1.5h after end)
        slot(mst('2026-02-03', '17:00')), // outside
      ];

      const busySlots = [
        busy(mst('2026-02-03', '09:30'), mst('2026-02-03', '10:00')), // morning
        busy(mst('2026-02-03', '13:00'), mst('2026-02-03', '13:30')), // near midday -> anchor
      ];

      const result = applySlotLimits(
        slots,
        busySlots,
        config({ max_slots_per_day: 3 }),
        currentDate,
        TZ,
        mulberry32(7)
      );

      expect(result.length).toBe(3);
      // All picks within 2h of the 13:00-13:30 booking (starts 11:00-15:30)
      for (const s of result) {
        expect(denverHour(s)).toBeGreaterThanOrEqual(11);
        expect(denverHour(s)).toBeLessThanOrEqual(15);
      }
    });
  });

  describe('Step 3: max_slots_per_day without bookings', () => {
    const currentDate = new Date('2026-02-03T14:00:00Z');

    it('selects from the 10am-2pm preferred window (seeded rng)', () => {
      const slots = [
        slot(mst('2026-02-03', '09:00')),
        slot(mst('2026-02-03', '10:00')), // in window
        slot(mst('2026-02-03', '11:00')), // in window
        slot(mst('2026-02-03', '12:00')), // in window
        slot(mst('2026-02-03', '13:00')), // in window
        slot(mst('2026-02-03', '14:00')),
        slot(mst('2026-02-03', '15:00')),
        slot(mst('2026-02-03', '16:00')),
      ];

      const result = applySlotLimits(
        slots,
        [],
        config({ max_slots_per_day: 2 }),
        currentDate,
        TZ,
        mulberry32(1)
      );

      expect(result.length).toBe(2);
      for (const s of result) {
        expect(denverHour(s)).toBeGreaterThanOrEqual(10);
        expect(denverHour(s)).toBeLessThan(14);
      }

      const again = applySlotLimits(
        slots,
        [],
        config({ max_slots_per_day: 2 }),
        currentDate,
        TZ,
        mulberry32(1)
      );
      expect(starts(again)).toEqual(starts(result));
    });

    it('max_slots_per_day = 1 picks the slot nearest noon', () => {
      const slots = [
        slot(mst('2026-02-03', '09:00')),
        slot(mst('2026-02-03', '11:00')), // 1h from noon
        slot(mst('2026-02-03', '12:30')), // 30m from noon - nearest
        slot(mst('2026-02-03', '16:00')),
      ];

      const result = applySlotLimits(
        slots,
        [],
        config({ max_slots_per_day: 1 }),
        currentDate,
        TZ
      );

      expect(starts(result)).toEqual([iso(mst('2026-02-03', '12:30'))]);
    });

    it('tops up with nearest-to-noon slots when the window has too few', () => {
      const slots = [
        slot(mst('2026-02-03', '08:00')), // 4h from noon
        slot(mst('2026-02-03', '09:00')), // 3h from noon
        slot(mst('2026-02-03', '12:00')), // only in-window slot
        slot(mst('2026-02-03', '16:00')), // 4h from noon
      ];

      const result = applySlotLimits(
        slots,
        [],
        config({ max_slots_per_day: 3 }),
        currentDate,
        TZ
      );

      // 12:00 (window) + 09:00 (nearest) + 08:00 (tie with 16:00, earlier wins)
      expect(starts(result)).toEqual([
        iso(mst('2026-02-03', '08:00')),
        iso(mst('2026-02-03', '09:00')),
        iso(mst('2026-02-03', '12:00')),
      ]);
    });

    it('groups days in the owner timezone, not UTC days', () => {
      const slots = [
        slot(mst('2026-02-03', '15:00')),
        slot(mst('2026-02-03', '16:00')),
        // Feb 3 23:30 Denver = Feb 4 06:30 UTC: still the same owner day
        slot(mst('2026-02-03', '23:30')),
      ];

      const result = applySlotLimits(
        slots,
        [],
        config({ max_slots_per_day: 2 }),
        currentDate,
        TZ
      );

      // One owner-tz day, so the limit applies to all three slots.
      // No window slots -> deterministic nearest-to-noon fill: 15:00, 16:00.
      expect(starts(result)).toEqual([
        iso(mst('2026-02-03', '15:00')),
        iso(mst('2026-02-03', '16:00')),
      ]);
    });
  });

  describe('Edge cases', () => {
    const currentDate = new Date('2026-02-03T14:00:00Z');

    it('returns fewer slots when available slots < limit', () => {
      const slots = [
        slot(mst('2026-02-03', '10:00')),
        slot(mst('2026-02-03', '11:00')),
      ];

      const result = applySlotLimits(
        slots,
        [],
        config({ max_slots_per_day: 5 }),
        currentDate,
        TZ
      );

      expect(result.length).toBe(2);
    });

    it('handles empty slots array', () => {
      const result = applySlotLimits(
        [],
        [],
        config({ max_days_per_week: 3, max_slots_per_day: 2 }),
        currentDate,
        TZ
      );

      expect(result).toEqual([]);
    });

    it('treats all-day events (owner-tz midnight to midnight) as no anchor', () => {
      const slots = [
        slot(mst('2026-02-03', '09:00')),
        slot(mst('2026-02-03', '10:00')),
        slot(mst('2026-02-03', '11:00')),
        slot(mst('2026-02-03', '12:00')),
        slot(mst('2026-02-03', '13:00')),
        slot(mst('2026-02-03', '16:00')),
      ];

      const busySlots = [
        // All-day event: Denver midnight to next Denver midnight
        busy(mst('2026-02-03', '00:00'), mst('2026-02-04', '00:00')),
      ];

      const result = applySlotLimits(
        slots,
        busySlots,
        config({ max_slots_per_day: 2 }),
        currentDate,
        TZ,
        mulberry32(3)
      );

      expect(result.length).toBe(2);
      // Falls back to the 10am-2pm preferred window
      for (const s of result) {
        expect(denverHour(s)).toBeGreaterThanOrEqual(10);
        expect(denverHour(s)).toBeLessThan(14);
      }
    });

    it('applies all three limits together (full premium setup)', () => {
      const monday = new Date('2026-02-02T15:00:00Z'); // Mon Feb 2, 08:00 MST
      const slots = [
        // Monday
        slot(mst('2026-02-02', '09:00')),
        slot(mst('2026-02-02', '10:00')),
        slot(mst('2026-02-02', '11:00')),
        // Tuesday (has booking 14:00-15:00)
        slot(mst('2026-02-03', '12:00')),
        slot(mst('2026-02-03', '13:00')),
        slot(mst('2026-02-03', '15:30')),
        // Wednesday
        slot(mst('2026-02-04', '10:00')),
        slot(mst('2026-02-04', '11:00')),
        // Thursday (has booking 15:00-16:00)
        slot(mst('2026-02-05', '13:00')),
        slot(mst('2026-02-05', '14:00')),
        slot(mst('2026-02-05', '16:30')),
        // Friday
        slot(mst('2026-02-06', '10:00')),
        slot(mst('2026-02-06', '11:00')),
        // Days beyond the 7-day window
        slot(mst('2026-02-09', '10:00')),
        slot(mst('2026-02-10', '10:00')),
      ];

      const busySlots = [
        busy(mst('2026-02-03', '14:00'), mst('2026-02-03', '15:00')), // Tue 2pm
        busy(mst('2026-02-05', '15:00'), mst('2026-02-05', '16:00')), // Thu 3pm
      ];

      const premium: SlotLimitConfig = {
        days_forward_limit: 7,
        max_days_per_week: 3,
        max_slots_per_day: 2,
      };

      const result = applySlotLimits(slots, busySlots, premium, monday, TZ, mulberry32(9));

      // 3 days x 2 slots
      expect(result.length).toBe(6);

      // Days: Tue + Thu (booked) + Mon (chronological fill); Feb 9/10 excluded
      const uniqueDays = [...new Set(result.map(denverDay))].sort((a, b) => a - b);
      expect(uniqueDays).toEqual([2, 3, 5]);

      // At most 2 slots per day
      for (const day of uniqueDays) {
        expect(result.filter((s) => denverDay(s) === day).length).toBeLessThanOrEqual(2);
      }

      // Output sorted by start time
      const times = result.map((s) => new Date(s.start).getTime());
      expect(times).toEqual([...times].sort((a, b) => a - b));
    });
  });
});
