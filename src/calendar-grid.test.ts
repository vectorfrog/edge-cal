import { describe, it, expect } from 'vitest';
import { calendarCells, parseHideWeekends } from './calendar-grid';

const days = (y: number, m: number, hide: boolean) =>
  calendarCells(y, m, hide).map((c) => (c.inMonth ? c.day : -c.day));

describe('calendarCells with weekends', () => {
  it('fills full weeks from Monday (December 2026 starts on a Tuesday)', () => {
    const cells = days(2026, 11, false);
    expect(cells).toHaveLength(35);
    expect(cells.slice(0, 3)).toEqual([-30, 1, 2]);
    expect(cells.slice(-4)).toEqual([31, -1, -2, -3]);
  });

  it('needs six rows for a month that starts on a Saturday', () => {
    expect(days(2026, 7, false)).toHaveLength(42);
  });

  it('has no filler for February 2027, which starts on a Monday', () => {
    const cells = days(2027, 1, false);
    expect(cells).toHaveLength(28);
    expect(cells.every((d) => d > 0)).toBe(true);
  });
});

describe('calendarCells without weekends', () => {
  it('keeps five days per week', () => {
    const cells = days(2026, 11, true);
    expect(cells).toHaveLength(25);
    expect(cells.slice(0, 10)).toEqual([-30, 1, 2, 3, 4, 7, 8, 9, 10, 11]);
    expect(cells.slice(-5)).toEqual([28, 29, 30, 31, -1]);
  });

  it('never shows a Saturday or a Sunday of the month', () => {
    for (let month = 0; month < 12; month++) {
      for (const cell of calendarCells(2026, month, true)) {
        if (!cell.inMonth) continue;
        const weekday = new Date(2026, month, cell.day).getDay();
        expect([0, 6]).not.toContain(weekday);
      }
    }
  });

  it('shows every weekday of the month once', () => {
    for (let month = 0; month < 12; month++) {
      const shown = calendarCells(2026, month, true).filter((c) => c.inMonth).map((c) => c.day);
      const expected: number[] = [];
      const last = new Date(2026, month + 1, 0).getDate();
      for (let d = 1; d <= last; d++) {
        const weekday = new Date(2026, month, d).getDay();
        if (weekday !== 0 && weekday !== 6) expected.push(d);
      }
      expect(shown).toEqual(expected);
    }
  });

  it('drops the first row when the month starts on a Saturday (August 2026)', () => {
    const cells = days(2026, 7, true);
    expect(cells.slice(0, 5)).toEqual([3, 4, 5, 6, 7]);
    expect(cells).toHaveLength(25);
    expect(cells.slice(-5)).toEqual([31, -1, -2, -3, -4]);
  });

  it('drops the first row when the month starts on a Sunday (November 2026)', () => {
    expect(days(2026, 10, true).slice(0, 5)).toEqual([2, 3, 4, 5, 6]);
  });

  it('always returns full rows of five', () => {
    for (let month = 0; month < 12; month++) {
      expect(calendarCells(2026, month, true).length % 5).toBe(0);
    }
  });
});

describe('parseHideWeekends', () => {
  it('hides weekends only for the exact value 0', () => {
    expect(parseHideWeekends({ weekends: '0' })).toBe(true);
    for (const value of ['1', 'false', 'no', '', '00', '0;}', undefined]) {
      expect(parseHideWeekends({ weekends: value })).toBe(false);
    }
  });
});
