import { describe, expect, it } from 'vitest';
import type { Finding, TermDiff } from './types';
import { scoreExplanations } from './explanationScoring';

const finding: Finding = {
  id: 'R01', severity: 'review', source: 'rule', title: 'Option period overlaps closing',
  plainLanguage: 'The 45-day option period may continue past the September 15, 2026 closing date.',
  affectedParties: ['buyer'], relatedFields: ['optionPeriod', 'closingDate'],
  citations: [{ clause: '23', quote: '45 days after the Effective Date; Closing Date: September 15, 2026', verified: true }],
};
const diff: TermDiff = {
  fieldPath: 'optionPeriod', changeType: 'modified', before: { kind: 'relative', days: 7 },
  after: { kind: 'relative', days: 45 }, citations: finding.citations, confidence: 'high',
};

describe('deterministic explanation scoring', () => {
  it('accepts grounded, hedged text that names a related field', () => {
    expect(scoreExplanations([finding], [diff]).passed).toBe(true);
  });

  it('flags unsupported numbers, legal conclusions, length, and missing field mentions', () => {
    const bad = { ...finding, relatedFields: ['optionPeriod'] as Finding['relatedFields'], plainLanguage: `The deadline is legally void and guaranteed to end in 99 days. ${'x'.repeat(410)}` };
    expect(scoreExplanations([bad], [diff])).toMatchObject({
      ungroundedNumbers: 1, legalConclusionFindings: 1, overLengthFindings: 1,
      missingRelatedFieldFindings: 1, passed: false,
    });
  });

  it('does not treat dates as unsupported when their components appear in the source citation', () => {
    const dated = { ...finding, plainLanguage: 'The closing date may be September 15, 2026.' };
    expect(scoreExplanations([dated], [diff]).ungroundedNumbers).toBe(0);
  });
});
