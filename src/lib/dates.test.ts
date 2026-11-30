import { describe, expect, it } from 'vitest';
import {
  addBusinessDays,
  addCalendarDays,
  isLeapYear,
  isFederalHoliday2026To2027,
  isWeekend,
  lastDayOfMonth,
  parseDateTermExpression,
  parseIsoDate,
  resolveDate,
} from './dates';

describe('date-only helpers', () => {
  it('validates leap years and month ends', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(lastDayOfMonth(2024, 2)).toBe('2024-02-29');
    expect(lastDayOfMonth(2025, 2)).toBe('2025-02-28');
    expect(lastDayOfMonth(2026, 4)).toBe('2026-04-30');
  });

  it('rejects invalid dates and avoids local timezone conversions', () => {
    expect(parseIsoDate('2024-02-29')).not.toBeNull();
    expect(parseIsoDate('2025-02-29')).toBeNull();
    expect(parseIsoDate('2026-2-03')).toBeNull();
    expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addCalendarDays('2024-12-31', 1)).toBe('2025-01-01');
    expect(addCalendarDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts business days and detects weekends', () => {
    expect(addBusinessDays('2026-08-07', 1)).toBe('2026-08-10');
    expect(addBusinessDays('2026-08-10', -1)).toBe('2026-08-07');
    expect(isWeekend('2026-08-08')).toBe(true);
    expect(isWeekend('2026-08-10')).toBe(false);
  });

  it('recognizes federal holidays in 2026-2027 and rolls relative deadlines forward', () => {
    expect(isFederalHoliday2026To2027('2026-09-07')).toBe(true);
    expect(isFederalHoliday2026To2027('2027-12-31')).toBe(true);
    expect(resolveDate(
      { kind: 'relative', days: 6, dayType: 'calendar', direction: 'after', anchor: 'effective_date' },
      { effectiveDate: '2026-09-01' },
    )).toEqual({ iso: '2026-09-08' });
  });

  it('resolves relative dates and reports missing anchors', () => {
    expect(resolveDate(
      { kind: 'relative', days: 7, dayType: 'calendar', direction: 'after', anchor: 'effective_date' },
      { effectiveDate: '2026-08-01' },
    )).toEqual({ iso: '2026-08-10' });
    expect(resolveDate(
      { kind: 'relative', days: 7, dayType: 'calendar', direction: 'after', anchor: 'closing_date' },
      {},
    )).toEqual({ iso: null, reason: 'Anchor date (closing_date) is not available.' });
  });

  it('parses absolute and relative contract date expressions without resolving them', () => {
    expect(parseDateTermExpression('September 15, 2026')).toEqual({ kind: 'absolute', iso: '2026-09-15' });
    expect(parseDateTermExpression('forty-five calendar days after the Effective Date')).toMatchObject({
      kind: 'relative', days: 45, dayType: 'calendar', direction: 'after', anchor: 'effective_date',
    });
    expect(parseDateTermExpression('seven business days before Closing Date')).toMatchObject({
      kind: 'relative', days: 7, dayType: 'business', direction: 'before', anchor: 'closing_date',
    });
  });
});
