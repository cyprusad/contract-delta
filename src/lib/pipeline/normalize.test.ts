import { describe, expect, it } from 'vitest';
import { formatClauses, normalizeDocument } from './normalize';

describe('normalizeDocument', () => {
  it('splits numbered sections and preserves their text', () => {
    const clauses = normalizeDocument('1. PARTIES\nBuyer: Jane Sample.\n\n5. SALES PRICE\nSales Price: $100.');
    expect(clauses).toEqual([
      { id: '1', heading: 'PARTIES', text: 'Buyer: Jane Sample.' },
      { id: '5', heading: 'SALES PRICE', text: 'Sales Price: $100.' },
    ]);
    expect(formatClauses(clauses)).toContain('[clause 5] SALES PRICE');
  });

  it('falls back to one clause when there are no markers', () => {
    expect(normalizeDocument('A short unmarked document.')).toEqual([
      { id: 'document', heading: 'Document', text: 'A short unmarked document.' },
    ]);
  });

  it('gives lettered sub-items stable ids beneath numbered paragraphs', () => {
    expect(normalizeDocument('5. SALES PRICE\nA. Cash portion\n$10.\nB. Financed portion\n$90.')).toMatchObject([
      { id: '5', heading: 'SALES PRICE' },
      { id: '5A', heading: 'Cash portion', text: '$10.' },
      { id: '5B', heading: 'Financed portion', text: '$90.' },
    ]);
  });
});
