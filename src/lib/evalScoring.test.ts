import { describe, expect, it } from 'vitest';
import { classifyBaseField, valueEquals } from './evalScoring';

describe('evaluation scoring helpers', () => {
  it('compares cents exactly, strings case-insensitively, and date terms by all fields', () => {
    expect(valueEquals(41_250_000, 41_250_000)).toBe(true);
    expect(valueEquals(41_250_000, 41_250_001)).toBe(false);
    expect(valueEquals('  Cash ', 'cash')).toBe(true);
    expect(valueEquals({ kind: 'relative', days: 7, dayType: 'calendar', direction: 'after', anchor: 'effective_date' },
      { kind: 'relative', days: 7, dayType: 'calendar', direction: 'after', anchor: 'effective_date' })).toBe(true);
    expect(valueEquals({ kind: 'relative', days: 7, dayType: 'calendar', direction: 'after', anchor: 'effective_date' },
      { kind: 'relative', days: 7, dayType: 'business', direction: 'after', anchor: 'effective_date' })).toBe(false);
  });

  it('distinguishes missed, wrong, correct, and hallucinated base values', () => {
    const term = { value: 41_250_000, raw: '$412,500', status: 'specified', confidence: 'high', citations: [] } as const;
    expect(classifyBaseField(41_250_000, term)).toBe('correct');
    expect(classifyBaseField(40_000_000, term)).toBe('wrong');
    expect(classifyBaseField(41_250_000, { ...term, value: null })).toBe('missed');
    expect(classifyBaseField({ status: 'not_specified' }, term)).toBe('hallucinated');
    expect(classifyBaseField({ status: 'not_specified' }, { ...term, value: null, status: 'not_specified' })).toBe('correct');
  });
});
