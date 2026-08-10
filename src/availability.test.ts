/**
 * Tests for calculateAvailableSlots.
 *
 * All instants are explicit UTC ISO strings and the owner timezone is always
 * passed explicitly, so the suite is independent of the machine TZ:
 *   TZ=UTC npx vitest run src/availability.test.ts
 *   TZ=America/Denver npx vitest run src/availability.test.ts
 *
 * "now" is controlled with fake timers since calculateAvailableSlots reads the
 * clock internally. Denver offsets in 2026: MST (UTC-7) until the spring-forward
 * transition on 2026-03-08 02:00, then MDT (UTC-6).
 */

import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  calculateAvailableSlots,
  type AvailabilityRule,
  type BusySlot,
} from './availability';

const DENVER = 'America/Denver';

const rule = (dayOfWeek: number, startTime: string, endTime: string): AvailabilityRule => ({
  dayOfWeek,
  startTime,
  endTime,
});

const setNow = (isoUtc: string): void => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(isoUtc));
};

afterEach(() => {
  vi.useRealTimers();
});

describe('calculateAvailableSlots', () => {
  describe('rule matching and window anchoring', () => {
    it('defaults to UTC: a 09:00 rule yields 09:00Z slots', () => {
      setNow('2026-02-02T00:00:00Z'); // Monday
      const rules = [rule(1, '09:00', '17:00')]; // Monday

      const slots = calculateAvailableSlots([], rules, 30, 1);

      expect(slots.length).toBe(16); // 8h window / 30-min stride
      expect(slots[0].start).toBe('2026-02-02T09:00:00.000Z');
      expect(slots[15].start).toBe('2026-02-02T16:30:00.000Z');
    });

    it('matches day-of-week and anchors the window in the owner timezone', () => {
      // Mon Feb 2, 22:00 in Denver -- already Tue Feb 3 in UTC
      setNow('2026-02-03T05:00:00Z');
      const rules = [rule(2, '09:00', '17:00')]; // Tuesday only

      // Owner tz Denver: day 0 is Monday (no rule), day 1 is Tuesday.
      // 09:00 MST = 16:00Z.
      const denverSlots = calculateAvailableSlots([], rules, 30, 2, DENVER);
      expect(denverSlots.length).toBe(16);
      expect(denverSlots[0].start).toBe('2026-02-03T16:00:00.000Z');
      expect(denverSlots[15].start).toBe('2026-02-03T23:30:00.000Z');

      // Owner tz UTC: day 0 is already Tuesday, window anchored at 09:00Z.
      const utcSlots = calculateAvailableSlots([], rules, 30, 1, 'UTC');
      expect(utcSlots[0].start).toBe('2026-02-03T09:00:00.000Z');
    });

    it('returns no slots on days without a matching rule', () => {
      setNow('2026-02-02T00:00:00Z'); // Monday
      const rules = [rule(3, '09:00', '17:00')]; // Wednesday only

      const slots = calculateAvailableSlots([], rules, 30, 2); // Mon + Tue

      expect(slots).toEqual([]);
    });

    it('returns no slots with an empty rule set', () => {
      setNow('2026-02-02T00:00:00Z');
      expect(calculateAvailableSlots([], [], 30, 7)).toEqual([]);
    });

    it('honors ALL rules for a day with split availability', () => {
      setNow('2026-02-02T00:00:00Z'); // Monday
      const rules = [rule(1, '09:00', '12:00'), rule(1, '13:00', '17:00')];

      const slots = calculateAvailableSlots([], rules, 30, 1);

      // 09:00-12:00 → 6 slots, 13:00-17:00 → 8 slots; the 12:00-13:00 gap empty
      expect(slots.length).toBe(14);
      expect(slots.map((s) => s.start)).toContain('2026-02-02T13:00:00.000Z');
      expect(slots.map((s) => s.start)).not.toContain('2026-02-02T12:00:00.000Z');
    });

    it('dedupes slots when rules for a day overlap', () => {
      setNow('2026-02-02T00:00:00Z'); // Monday
      const rules = [rule(1, '09:00', '11:00'), rule(1, '10:00', '12:00')];

      const slots = calculateAvailableSlots([], rules, 30, 1);

      const starts = slots.map((s) => s.start);
      expect(new Set(starts).size).toBe(starts.length);
      expect(starts.length).toBe(6); // 09:00-12:00 combined, 30-min stride
    });

    it('keeps a recently-started slot within pastGraceMs', () => {
      setNow('2026-02-02T09:05:00Z'); // Monday, five minutes past 09:00
      const rules = [rule(1, '09:00', '17:00')];

      const noGrace = calculateAvailableSlots([], rules, 30, 1);
      expect(noGrace[0].start).toBe('2026-02-02T09:30:00.000Z');

      const withGrace = calculateAvailableSlots([], rules, 30, 1, 'UTC', 10 * 60 * 1000);
      expect(withGrace[0].start).toBe('2026-02-02T09:00:00.000Z');
    });
  });

  describe('slot stride and duration', () => {
    it('generates slots on a 30-minute stride', () => {
      setNow('2026-02-02T00:00:00Z');
      const rules = [rule(1, '09:00', '11:00')];

      const slots = calculateAvailableSlots([], rules, 30, 1);

      expect(slots.map((s) => s.start)).toEqual([
        '2026-02-02T09:00:00.000Z',
        '2026-02-02T09:30:00.000Z',
        '2026-02-02T10:00:00.000Z',
        '2026-02-02T10:30:00.000Z',
      ]);
    });

    it('only offers slots whose full duration fits in the window', () => {
      setNow('2026-02-02T00:00:00Z');
      const rules = [rule(1, '09:00', '10:30')];

      const slots = calculateAvailableSlots([], rules, 60, 1);

      // 09:00-10:00 and 09:30-10:30 fit; 10:00-11:00 does not
      expect(slots.map((s) => s.start)).toEqual([
        '2026-02-02T09:00:00.000Z',
        '2026-02-02T09:30:00.000Z',
      ]);
      expect(slots[0].end).toBe('2026-02-02T10:00:00.000Z');
    });

    it('returns nothing when the duration never fits the window', () => {
      setNow('2026-02-02T00:00:00Z');
      const rules = [rule(1, '09:00', '10:30')];

      expect(calculateAvailableSlots([], rules, 120, 1)).toEqual([]);
    });
  });

  describe('busy time exclusion', () => {
    it('excludes partial overlaps on both edges but keeps touching slots', () => {
      setNow('2026-02-02T00:00:00Z');
      const rules = [rule(1, '09:00', '12:00')];
      const busy: BusySlot[] = [
        { start: '2026-02-02T09:45:00Z', end: '2026-02-02T10:15:00Z' },
        { start: '2026-02-02T11:00:00Z', end: '2026-02-02T11:30:00Z' },
      ];

      const slots = calculateAvailableSlots(busy, rules, 30, 1);

      expect(slots.map((s) => s.start)).toEqual([
        '2026-02-02T09:00:00.000Z', // ends 09:30, before busy starts
        // 09:30 excluded: overlaps 09:45-10:15 at its tail
        // 10:00 excluded: overlaps 09:45-10:15 at its head
        '2026-02-02T10:30:00.000Z', // ends exactly at 11:00 busy start (touching)
        // 11:00 excluded: fully covered
        '2026-02-02T11:30:00.000Z', // starts exactly at busy end (touching)
      ]);
    });

    it('yields no slots on a day fully covered by an all-day busy event', () => {
      // Tue Feb 3, 07:00 Denver
      setNow('2026-02-03T14:00:00Z');
      const rules = [rule(2, '09:00', '17:00')];
      const busy: BusySlot[] = [
        // Denver midnight to Denver midnight (MST = UTC-7)
        { start: '2026-02-03T07:00:00Z', end: '2026-02-04T07:00:00Z' },
      ];

      const slots = calculateAvailableSlots(busy, rules, 30, 1, DENVER);

      expect(slots).toEqual([]);
    });
  });

  describe('past-slot filtering', () => {
    it('drops slots starting before the current time', () => {
      setNow('2026-02-02T13:10:00Z'); // Monday, 13:10 UTC
      const rules = [rule(1, '09:00', '17:00')];

      const slots = calculateAvailableSlots([], rules, 30, 1);

      // 13:00 already started; first offered slot is 13:30
      expect(slots[0].start).toBe('2026-02-02T13:30:00.000Z');
      expect(slots.length).toBe(7); // 13:30 .. 16:30
    });

    it('keeps a slot starting exactly at the current time', () => {
      setNow('2026-02-02T13:00:00Z');
      const rules = [rule(1, '09:00', '17:00')];

      const slots = calculateAvailableSlots([], rules, 30, 1);

      expect(slots[0].start).toBe('2026-02-02T13:00:00.000Z');
    });
  });

  describe('timezone correctness and DST', () => {
    it('a 09:00 America/Denver rule yields 16:00Z (MST) or 15:00Z (MDT) slots', () => {
      // Sat Mar 7, 05:00 MST -- the day before the 2026 spring-forward
      setNow('2026-03-07T12:00:00Z');
      const rules = [
        rule(6, '09:00', '17:00'), // Saturday
        rule(0, '09:00', '17:00'), // Sunday (DST transition day)
      ];

      const slots = calculateAvailableSlots([], rules, 30, 2, DENVER);

      const saturday = slots.filter((s) => s.start.startsWith('2026-03-07'));
      const sunday = slots.filter((s) => !s.start.startsWith('2026-03-07'));

      // Saturday: MST, 09:00 wall = 16:00Z
      expect(saturday.length).toBe(16);
      expect(saturday[0].start).toBe('2026-03-07T16:00:00.000Z');

      // Sunday Mar 8 (spring forward at 02:00): MDT, 09:00 wall = 15:00Z.
      // The 09:00-17:00 wall-clock window still yields a full 16 slots.
      expect(sunday.length).toBe(16);
      expect(sunday[0].start).toBe('2026-03-08T15:00:00.000Z');
      expect(sunday[15].start).toBe('2026-03-08T22:30:00.000Z'); // 16:30 MDT
      expect(sunday[0].startTime).toBe('9:00 AM');
      expect(sunday[15].startTime).toBe('4:30 PM');
    });
  });

  describe('formatted output strings', () => {
    it('formats startTime and date in the owner timezone', () => {
      setNow('2026-02-03T05:00:00Z'); // Mon Feb 2, 22:00 Denver
      const rules = [rule(2, '09:00', '17:00')]; // Tuesday

      const slots = calculateAvailableSlots([], rules, 30, 2, DENVER);

      expect(slots[0].startTime).toBe('9:00 AM');
      expect(slots[0].date).toBe('Tuesday, February 3');
      expect(slots[15].startTime).toBe('4:30 PM');
      // 23:30Z is Feb 3 in Denver even though UTC has not rolled over... (it has:
      // 23:30Z Feb 3 is 16:30 Denver) -- date label must be the Denver day.
      expect(slots[15].date).toBe('Tuesday, February 3');
    });

    it('labels the date by the owner-timezone day, not the UTC day', () => {
      setNow('2026-02-03T05:00:00Z');
      // Tuesday evening rule: 18:00-20:00 Denver = 01:00-03:00Z Wednesday
      const rules = [rule(2, '18:00', '20:00')];

      const slots = calculateAvailableSlots([], rules, 30, 2, DENVER);

      expect(slots.length).toBe(4);
      expect(slots[0].start).toBe('2026-02-04T01:00:00.000Z'); // UTC Wednesday
      expect(slots[0].date).toBe('Tuesday, February 3'); // Denver Tuesday
      expect(slots[0].startTime).toBe('6:00 PM');
    });
  });
});
