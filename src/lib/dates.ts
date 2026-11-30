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

export function parseDateTermExpression(
  expression: string,
  defaultAnchor: 'effective_date' | 'closing_date' = 'effective_date',
): DateTerm | null {
  const text = expression.trim().replace(/[.]$/, '');
  if (isIsoDate(text)) return { kind: 'absolute', iso: text };

  const monthNames: Record<string, number> = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3,
    april: 4, apr: 4, may: 5, june: 6, jun: 6, july: 7, jul: 7,
    august: 8, aug: 8, september: 9, sep: 9, sept: 9, october: 10, oct: 10,
    november: 11, nov: 11, december: 12, dec: 12,
  };
  const namedDate = /\b(january|jan\.?|february|feb\.?|march|mar\.?|april|apr\.?|may|june|jun\.?|july|jul\.?|august|aug\.?|september|sept?\.?|october|oct\.?|november|nov\.?|december|dec\.?)\s+(\d{1,2})(?:st|nd|rd|th)?[,]?\s+(\d{4})\b/i.exec(text);
  if (namedDate) {
    const monthKey = namedDate[1].replace('.', '').toLowerCase();
    const iso = formatIsoDate(Number(namedDate[3]), monthNames[monthKey], Number(namedDate[2]));
    return { kind: 'absolute', iso };
  }
  const numericDate = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(text);
  if (numericDate) return { kind: 'absolute', iso: formatIsoDate(Number(numericDate[3]), Number(numericDate[1]), Number(numericDate[2])) };

  const relative = /(?:within\s+)?(\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|forty-five|sixty)\s+(?:(calendar|business)\s+)?days?\s+(after|before)\s+(?:the\s+)?(effective date|closing date)\b/i.exec(text);
  if (!relative) return null;
  const words: Record<string, number> = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
    eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
    fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, sixty: 60,
  };
  const amount = /^\d+$/.test(relative[1]) ? Number(relative[1]) : words[relative[1].toLowerCase()];
  if (amount === undefined) return null;
  const anchor = relative[4].toLowerCase() === 'effective date' ? 'effective_date' : 'closing_date';
  return {
    kind: 'relative',
    days: amount,
    dayType: relative[2]?.toLowerCase() === 'business' ? 'business' : 'calendar',
    direction: relative[3].toLowerCase() as 'after' | 'before',
    anchor: anchor ?? defaultAnchor,
    anchorText: relative[4],
  };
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
  if (policy.rollForwardNonBusinessDay && isNonBusinessDay(iso)) iso = rollForwardToBusinessDay(iso);
  return { iso };
}

export function isFederalHoliday2026To2027(iso: string): boolean {
  const parts = parseIsoDate(iso);
  if (!parts || (parts.year !== 2026 && parts.year !== 2027)) return false;
  return federalHolidays(parts.year).has(iso);
}

export function isNonBusinessDay(iso: string): boolean {
  return isWeekend(iso) || isFederalHoliday2026To2027(iso);
}

export function rollForwardToBusinessDay(iso: string): string {
  let result = iso;
  while (isNonBusinessDay(result)) result = addCalendarDays(result, 1);
  return result;
}

function requireDate(iso: string): { year: number; month: number; day: number } {
  const parsed = parseIsoDate(iso);
  if (!parsed) throw new RangeError(`Invalid ISO date: ${iso}`);
  return parsed;
}

function federalHolidays(year: number): Set<string> {
  const fixed = [`${year}-01-01`, `${year}-06-19`, `${year}-07-04`, `${year}-11-11`, `${year}-12-25`];
  const nextNewYear = `${year + 1}-01-01`;
  if (dayOfWeek(nextNewYear) === 6) fixed.push(addCalendarDays(nextNewYear, -1));
  if (dayOfWeek(nextNewYear) === 0) fixed.push(addCalendarDays(nextNewYear, 1));
  const observed = new Set<string>();
  for (const date of fixed) {
    observed.add(date);
    if (dayOfWeek(date) === 6) observed.add(addCalendarDays(date, -1));
    if (dayOfWeek(date) === 0) observed.add(addCalendarDays(date, 1));
  }
  observed.add(nthWeekdayOfMonth(year, 1, 1, 3));
  observed.add(nthWeekdayOfMonth(year, 2, 1, 3));
  observed.add(lastWeekdayOfMonth(year, 5, 1));
  observed.add(nthWeekdayOfMonth(year, 9, 1, 1));
  observed.add(nthWeekdayOfMonth(year, 10, 1, 2));
  observed.add(nthWeekdayOfMonth(year, 11, 4, 4));
  return observed;
}

function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): string {
  const first = formatIsoDate(year, month, 1);
  const delta = (weekday - dayOfWeek(first) + 7) % 7 + (nth - 1) * 7;
  return addCalendarDays(first, delta);
}

function lastWeekdayOfMonth(year: number, month: number, weekday: number): string {
  const date = lastDayOfMonth(year, month);
  const delta = (dayOfWeek(date) - weekday + 7) % 7;
  return addCalendarDays(date, -delta);
}
