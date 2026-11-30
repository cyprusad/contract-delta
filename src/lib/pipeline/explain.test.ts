import { describe, expect, it } from 'vitest';
import type { LlmCall } from '../llm';
import type { Finding, TermDiff } from '../types';
import { explain } from './explain';

const citation = { clause: '5', quote: 'Sales Price: $412,500.00.', verified: true };
const finding: Finding = {
  id: 'R04', severity: 'critical', source: 'rule', title: 'Price totals do not match', plainLanguage: '',
  affectedParties: ['buyer', 'seller'], relatedFields: ['salesPriceCents'], citations: [citation],
};
const diff: TermDiff = {
  fieldPath: 'salesPriceCents', changeType: 'modified', before: 41_250_000, after: 42_250_000,
  citations: [citation], confidence: 'high',
};

describe('explain', () => {
  it('adds only model findings backed by verified diff citations', async () => {
    const llm: LlmCall = async () => ({ content: JSON.stringify({
      findings: [{ id: 'R04', plainLanguage: 'This may affect the amount to be financed.' }],
      extra: [
        { fieldPath: 'salesPriceCents', severity: 'review', title: 'Review price', plainLanguage: 'This could affect closing costs.', affectedParties: ['buyer'], citation: { clause: '5', quote: 'Sales Price: $412,500.00.' } },
        { fieldPath: 'salesPriceCents', severity: 'review', title: 'Unsupported', plainLanguage: 'This could affect closing costs.', affectedParties: ['buyer'], citation: { clause: '5', quote: 'invented quote' } },
      ],
    }) });
    const result = await explain([finding], [diff], llm, { model: 'fake' });
    expect(result.findings).toHaveLength(2);
    expect(result.findings[1]).toMatchObject({ id: 'M01', source: 'model', citations: [{ verified: true }] });
    expect(result.warnings).toContain('Dropped model finding without a verified diff citation for salesPriceCents.');
  });
});
