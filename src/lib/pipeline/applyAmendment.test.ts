import { describe, expect, it } from 'vitest';
import type { DealTerms } from '../types';
import { applyAmendment } from './applyAmendment';

const empty = { value: null, raw: null, status: 'not_specified' as const, confidence: 'low' as const, citations: [] };

function baseTerms(): DealTerms {
  return {
    effectiveDate: { ...empty, value: '2026-08-01', status: 'specified', confidence: 'high' },
    closingDate: { ...empty, value: { kind: 'absolute', iso: '2026-09-15' }, status: 'specified', confidence: 'high' },
    possession: empty, salesPriceCents: { ...empty, value: 41_250_000, status: 'specified', confidence: 'high' },
    cashPortionCents: empty, financedPortionCents: empty, earnestMoneyCents: empty, optionFeeCents: empty,
    sellerConcessionsCents: empty, optionPeriod: empty, financingType: empty,
    financingApprovalDeadline: empty, repairCapCents: empty, titlePolicyPaidBy: empty,
    surveyPaidBy: empty, hasHoa: empty, specialProvisions: empty,
  };
}

describe('applyAmendment', () => {
  it('surfaces a claimed-before mismatch and retains the amended value', () => {
    const result = applyAmendment(baseTerms(), {
      changes: [{
        fieldPath: 'salesPriceCents', claimedBefore: '$400,000.00', after: '$422,500.00',
        citation: { clause: '1', quote: 'Sales price changed.', verified: true }, confidence: 'high',
      }],
      unmappedChanges: [],
    });
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]?.actualBefore).toBe(41_250_000);
    expect(result.terms.salesPriceCents.value).toBe(42_250_000);
  });
});
