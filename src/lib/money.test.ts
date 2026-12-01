import { describe, expect, it } from 'vitest';
import { formatCents, parseMoneyToCents } from './money';

describe('money helpers', () => {
  it('parses dollar values into integer cents without float math', () => {
    expect(parseMoneyToCents('$1,234.50')).toBe(123450);
    expect(parseMoneyToCents('412,500.00 dollars')).toBe(41250000);
    expect(parseMoneyToCents('$412,500.00.')).toBe(41250000);
    expect(parseMoneyToCents('$412,500')).toBe(41250000);
    expect(parseMoneyToCents('0.5')).toBe(50);
  });

  it('rejects malformed and ambiguous input', () => {
    expect(parseMoneyToCents('about $10')).toBeNull();
    expect(parseMoneyToCents('$1,23.00')).toBeNull();
    expect(parseMoneyToCents('$12.345')).toBeNull();
  });

  it('formats integer cents for display', () => {
    expect(formatCents(123450)).toBe('$1,234.50');
    expect(formatCents(-50)).toBe('-$0.50');
  });
});
