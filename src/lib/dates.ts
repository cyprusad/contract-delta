import type { DateTerm } from './types';

export type DateResolution = { iso: string | null; reason?: string };
export type DayCountingPolicy = {
  relativeDayType: 'calendar' | 'business';
  rollForwardNonBusinessDay: boolean;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse a date-only ISO value without invoking implementation-dependent string parsing. */
export function parseIsoDate(iso: string): { year: number; month: number; day: number } | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isIsoDate(iso: string): boolean {
  return parseIsoDate(iso) !== null;
}

export function formatIsoDate(year: number, month: number, day: number): string {
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) {
    throw new RangeError('Invalid calendar date');
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) throw new RangeError('Month must be from 1 to 12');
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function lastDayOfMonth(year: number, month: number): string {
  return formatIsoDate(year, month, daysInMonth(year, month));
}

export function addCalendarDays(iso: string, days: number): string {
  const parts = requireDate(iso);
  if (!Number.isInteger(days)) throw new RangeError('Day offset must be an integer');
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return formatIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function dayOfWeek(iso: string): number {
  const { year, month, day } = requireDate(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function isWeekend(iso: string): boolean {
  const weekday = dayOfWeek(iso);
  return weekday === 0 || weekday === 6;
}

export function addBusinessDays(iso: string, days: number): string {
  if (!Number.isInteger(days)) throw new RangeError('Day offset must be an integer');
  let result = iso;
  let remaining = Math.abs(days);
  const direction = days < 0 ? -1 : 1;
  while (remaining > 0) {
    result = addCalendarDays(result, direction);
    if (!isWeekend(result)) remaining -= 1;
  }
  return result;
}

export function rollForwardToWeekday(iso: string): string {
  let result = iso;
  while (isWeekend(result)) result = addCalendarDays(result, 1);
  return result;
}

export function resolveDate(
  term: DateTerm | null,
  context: { effectiveDate?: string | null; closingDate?: string | null },
  policy: DayCountingPolicy = { relativeDayType: 'calendar', rollForwardNonBusinessDay: true },
): DateResolution {
  if (term === null) return { iso: null, reason: 'Date term is not specified.' };
  if (term.kind === 'absolute') {
    return isIsoDate(term.iso) ? { iso: term.iso } : { iso: null, reason: 'Absolute date is invalid.' };
  }

  const anchor = term.anchor === 'effective_date'
    ? context.effectiveDate
    : term.anchor === 'closing_date'
      ? context.closingDate
      : null;
  if (!anchor) return { iso: null, reason: `Anchor date (${term.anchor}) is not available.` };
  if (!isIsoDate(anchor)) return { iso: null, reason: 'Anchor date is invalid.' };
  if (!Number.isInteger(term.days) || term.days < 0) {
    return { iso: null, reason: 'Relative day count is invalid.' };
  }

  const signedDays = term.direction === 'before' ? -term.days : term.days;
  const dayType = term.dayType ?? policy.relativeDayType;
  let iso = dayType === 'business' ? addBusinessDays(anchor, signedDays) : addCalendarDays(anchor, signedDays);
  if (policy.rollForwardNonBusinessDay && isWeekend(iso)) iso = rollForwardToWeekday(iso);
  return { iso };
}

function requireDate(iso: string): { year: number; month: number; day: number } {
  const parsed = parseIsoDate(iso);
  if (!parsed) throw new RangeError(`Invalid ISO date: ${iso}`);
  return parsed;
}
