import { describe, expect, it } from 'vitest';
import type { Cited, DateTerm, DealTerms } from './types';
import { runRules } from './rules';
import { diffStates } from './pipeline/diff';

const citation = { clause: '9', quote: 'Closing Date: September 15, 2026.', verified: true };
const absent = { value: null, raw: null, status: 'not_specified' as const, confidence: 'low' as const, citations: [] };

function dateTerm(iso: string): Cited<DateTerm> {
  return { value: { kind: 'absolute', iso }, raw: iso, status: 'specified', confidence: 'high', citations: [citation] };
}

function terms(values: Partial<DealTerms> = {}): DealTerms {
  return {
    effectiveDate: { value: '2026-08-01', raw: 'August 1, 2026', status: 'specified', confidence: 'high', citations: [citation] },
    closingDate: dateTerm('2026-09-15'),
    possession: absent,
    salesPriceCents: absent,
    cashPortionCents: absent,
    financedPortionCents: absent,
    earnestMoneyCents: absent,
    optionFeeCents: absent,
    sellerConcessionsCents: absent,
    optionPeriod: { value: { kind: 'relative', days: 7, dayType: 'calendar', direction: 'after', anchor: 'effective_date' }, raw: 'seven days after Effective Date', status: 'specified', confidence: 'high', citations: [citation] },
    financingType: absent,
    financingApprovalDeadline: dateTerm('2026-09-01'),
    repairCapCents: absent,
    titlePolicyPaidBy: absent,
    surveyPaidBy: absent,
    hasHoa: absent,
    specialProvisions: absent,
    ...values,
  };
}

describe('deterministic rules', () => {
  it('detects broken deadline ordering and a late closing relative to financing', () => {
    const before = terms();
    const after = terms({
      optionPeriod: dateTerm('2026-10-03'),
      closingDate: dateTerm('2026-10-01'),
    });
    const ids = runRules(before, after, diffStates(before, after)).map((finding) => finding.id);
    expect(ids).toContain('R01');
    expect(ids).toContain('R02');
    expect(ids).toContain('R03');
  });

  it('detects observed federal holidays within 2026-2027', () => {
    const before = terms();
    const after = terms({ closingDate: dateTerm('2026-07-03') });
    expect(runRules(before, after, diffStates(before, after)).map((finding) => finding.id)).toContain('R06');
  });

  it('flags early possession without a lease reference', () => {
    const before = terms();
    const after = terms({
      possession: { value: 'other', raw: 'Possession before closing.', status: 'specified', confidence: 'high', citations: [citation] },
    });
    expect(runRules(before, after, diffStates(before, after)).map((finding) => finding.id)).toContain('R07');
  });

  it('reports earnest money or concessions changes and unmapped changes', () => {
    const before = terms();
    const after = terms({ earnestMoneyCents: { value: 100_000, raw: '$1,000', status: 'specified', confidence: 'high', citations: [citation] } });
    const diff = diffStates(before, after);
    expect(runRules(before, after, diff).map((finding) => finding.id)).toContain('R08');
    expect(runRules(before, after, diff, { unmapped: [{ description: 'Shared driveway', citation, amendmentIndex: 1 }] }).map((finding) => finding.id)).toContain('R10');
  });

  it('describes claimed-before conflicts as review findings', () => {
    const before = terms();
    const conflict = {
      fieldPath: 'salesPriceCents' as const, claimedBefore: '$400,000.00', actualBefore: 41_250_000,
      citation: { clause: '1', quote: 'Sales Price changed.', verified: true },
    };
    const review = runRules(before, before, [], { conflicts: [conflict] }).find((finding) => finding.id === 'R10');
    expect(review?.title).toBe('Amendment assumes a different current value');
    expect(review?.suggestedAction).toContain('41250000');
  });
});
