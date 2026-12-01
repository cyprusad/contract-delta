import { describe, expect, it } from 'vitest';
import { normalizeHoaCheckbox, normalizeSpecialProvisions, normalizeSpecialProvisionsEntry, parseMoneyForField } from './extractTerms';

describe('money extraction normalization', () => {
  it('parses sentence-punctuated values with the expected field label', () => {
    expect(parseMoneyForField('Sales Price: $412,500.00.', 'salesPriceCents')).toBe(41250000);
    expect(parseMoneyForField('Cash portion: $82,500.00.', 'cashPortionCents')).toBe(8250000);
    expect(parseMoneyForField('Financed portion: $330,000.00.', 'financedPortionCents')).toBe(33000000);
  });

  it('does not take a nearby amount when the requested label is absent', () => {
    expect(parseMoneyForField('Earnest money: $5,000; option fee: $250.', 'optionFeeCents')).toBe(25000);
    expect(parseMoneyForField('Earnest money: $5,000.', 'optionFeeCents')).toBeNull();
  });

  it('marks disagreeing numeric and written money values unclear', () => {
    expect(parseMoneyForField('Sales Price: $400,000 (Four Hundred Fifty Thousand Dollars)', 'salesPriceCents')).toBeNull();
    expect(parseMoneyForField('Sales Price: $400,000 (Four Hundred Thousand Dollars)', 'salesPriceCents')).toBe(40000000);
  });

  it('handles HOA checkbox combinations deterministically', () => {
    const base = { value: true, raw: '[X] Yes', status: 'specified' as const, confidence: 'high' as const, citations: [{ clause: '1', quote: '[X] Yes [X] No', verified: true }] };
    expect(normalizeHoaCheckbox(base)).toMatchObject({ value: null, status: 'unclear' });
    expect(normalizeHoaCheckbox({ ...base, citations: [{ clause: '1', quote: '[ ] Yes [ ] No', verified: true }] })).toMatchObject({ value: null, status: 'not_specified' });
    expect(normalizeHoaCheckbox({ ...base, citations: [{ clause: '1', quote: '[ ] Yes [X] No', verified: true }] })).toMatchObject({ value: false, status: 'specified' });
  });

  it('splits explicit lettered or numbered provision lists without splitting sentence prose', () => {
    expect(normalizeSpecialProvisions('SPECIAL PROVISIONS (a) Inspect roof. (b) Keep refrigerator. (c) Keep mailbox.'))
      .toEqual(['Inspect roof.', 'Keep refrigerator.', 'Keep mailbox.']);
    expect(normalizeSpecialProvisions('Buyer may inspect the roof. Seller will leave the refrigerator.'))
      .toEqual(['Buyer may inspect the roof. Seller will leave the refrigerator.']);
    expect(normalizeSpecialProvisions('SPECIAL PROVISIONS\n(a) Inspect roof.\n(b) Keep refrigerator.\n(c) Keep mailbox.'))
      .toEqual(['Inspect roof.', 'Keep refrigerator.', 'Keep mailbox.']);
    const evidence = 'SPECIAL PROVISIONS\n(a) Inspect roof.\n(b) Keep refrigerator.\n(c) Keep mailbox.';
    expect(normalizeSpecialProvisionsEntry({ value: ['all provisions together'], raw: evidence, citations: [{ quote: evidence }] }).value)
      .toEqual(['Inspect roof.', 'Keep refrigerator.', 'Keep mailbox.']);
  });
});
