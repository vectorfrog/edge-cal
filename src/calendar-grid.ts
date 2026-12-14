/**
 * Month grid layout for the booking page calendar.
 *
 * The booking page injects this function's source into its client script,
 * so the browser and the tests run the same code. Keep it self-contained:
 * no imports and no references to anything outside the function body.
 */

export interface CalendarCell {
  /** Day of the month shown in the cell. */
  day: number;
  /** False for the filler days of the previous and the next month. */
  inMonth: boolean;
}

/**
 * Cells of a month grid in display order. Weeks start on Monday.
 * With hideWeekends, the grid has 5 columns and no Saturday or Sunday.
 */
export function calendarCells(
  year: number,
  month: number,
  hideWeekends: boolean
): CalendarCell[] {
  const cells: CalendarCell[] = [];
  const start = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const total = Math.ceil((start + daysInMonth) / 7) * 7;

  for (let i = 0; i < total; i++) {
    if (hideWeekends && i % 7 >= 5) continue;
    // A month that starts on a weekend has no weekday in its first row.
    // Skip that row so the grid does not open with a row of filler days.
    if (hideWeekends && start >= 5 && i < 7) continue;

    const day = i - start + 1;
    if (day < 1) cells.push({ day: prevMonthDays + day, inMonth: false });
    else if (day > daysInMonth) cells.push({ day: day - daysInMonth, inMonth: false });
    else cells.push({ day, inMonth: true });
  }
  return cells;
}

/**
 * Reads the `weekends` query parameter. Only the exact value "0" hides the
 * weekend columns, so any other value keeps the default calendar.
 */
export function parseHideWeekends(
  query: Record<string, string | undefined>
): boolean {
  return query.weekends === '0';
}
