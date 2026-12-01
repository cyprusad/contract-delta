import { describe, expect, it } from 'vitest';
import type { LlmCall } from '@/lib/llm';
import { runPipeline } from './run';
import { extractTerms } from './extractTerms';
import { loadPdfScenario } from '@/lib/documents/loadPdfScenario';

const scenarios = [
  { id: 's1-closing-date', ruleIds: ['R09'], amendmentType: 'closing' },
  { id: 's2-price-financing-mismatch', ruleIds: ['R04', 'R05'], amendmentType: 'price' },
  { id: 's3-option-past-closing', ruleIds: ['R02'], amendmentType: 'option' },
] as const;

describe('pipeline with an injected fake LLM', () => {
  for (const scenario of scenarios) {
    it(`runs ${scenario.id} end to end`, async () => {
      const contract = await readFixture(scenario.id, '01-contract.txt');
      const amendment = await readFixture(scenario.id, '02-amendment-1.txt');
      const llm = fakeLlm(scenario.id);
      const progress: { stage: string; completed: number; total: number }[] = [];
      const result = await runPipeline({
        scenarioId: scenario.id,
        contract,
        amendments: [amendment],
        llm,
        modelExtract: 'fake-extract',
        modelExplain: 'fake-explain',
        onProgress: (item) => progress.push(item),
      });

      expect(progress[0]).toMatchObject({ stage: 'extracting', completed: 0, total: 5 });
      expect(progress.filter((item) => item.stage === 'extracting').at(-1)).toMatchObject({ completed: 5, total: 5 });
      expect(progress.some((item) => item.stage === 'amending')).toBe(true);
      expect(progress.at(-1)).toMatchObject({ stage: 'explaining', completed: 1, total: 1 });
      expect(result.versions).toHaveLength(2);
      expect(result.warnings).toEqual([]);
      expect(result.diffs[0]?.items).toHaveLength(1);
      expect(result.findings.map((finding) => finding.id)).toEqual(scenario.ruleIds);
      expect(result.findings.every((finding) => finding.plainLanguage.includes('may') || finding.plainLanguage.includes('could'))).toBe(true);
      expect(result.findings.every((finding) => finding.source === 'rule')).toBe(true);

      if (scenario.amendmentType === 'closing') {
        expect(result.diffs[0]?.items[0]).toMatchObject({ fieldPath: 'closingDate', after: { kind: 'absolute', iso: '2026-09-25' } });
      }
      if (scenario.amendmentType === 'price') {
        expect(result.versions[1]?.terms.salesPriceCents.value).toBe(42_250_000);
      }
      if (scenario.amendmentType === 'option') {
        expect(result.versions[1]?.terms.optionPeriod.value).toMatchObject({ kind: 'relative', days: 45 });
      }
    });
  }

  it('reconciles filled form fields with flattened PDF text through the normal pipeline', async () => {
    const pdfScenario = await loadPdfScenario('s1-closing-date');
    expect(pdfScenario).not.toBeNull();
    const result = await runPipeline({
      scenarioId: 's1-closing-date',
      contract: pdfScenario!.text[0],
      amendments: pdfScenario!.text.slice(1),
      pdfDocuments: pdfScenario!.documents.map((text, index) => ({ id: pdfScenario!.documentIds[index], text, form: pdfScenario!.formDocuments[index] })),
      llm: fakeLlm('s1-closing-date', false, true),
      modelExtract: 'fake-extract',
      modelExplain: 'fake-explain',
    });

    expect(result.versions).toHaveLength(2);
    expect(result.findings.map((finding) => finding.id)).toEqual(['R09']);
    expect(result.versions[0]?.terms.salesPriceCents.value).toBe(41_250_000);
    expect(result.versions[0]?.terms.salesPriceCents.citations.map((citation) => citation.source?.method).sort()).toEqual(['acroform', 'page_text']);
    expect(result.versions[0]?.terms.salesPriceCents.reading).toBe('both_agree');
    expect(result.versions[1]?.terms.closingDate.value).toMatchObject({ kind: 'absolute', iso: '2026-09-25' });
    expect(result.versions[1]?.terms.closingDate.citations.map((citation) => citation.source?.method).sort()).toEqual(['acroform', 'page_text']);
    expect(result.versions[1]?.terms.closingDate.reading).toBe('both_agree');
    expect(result.sources).toHaveLength(2);
    expect(result.coverage).toMatchObject({ analyzedFields: 20, pagesParsed: 13, pagesNeedReview: 0, totalFields: 331 });
    expect(result.warnings.some((warning) => warning.includes('disagree'))).toBe(false);
  });

  it('keeps a live-path disagreement unclear and adds a human-review finding', async () => {
    const pdfScenario = await loadPdfScenario('s1-closing-date');
    expect(pdfScenario).not.toBeNull();
    const pdfDocuments = pdfScenario!.documents.map((text, index) => {
      const form = pdfScenario!.formDocuments[index];
      if (index !== 0) return { id: pdfScenario!.documentIds[index], text, form };
      return {
        id: pdfScenario!.documentIds[index],
        text,
        form: {
          ...form,
          fields: form.fields.map((field) => field.name === 'undefined_5' ? { ...field, value: '413,000' } : field),
        },
      };
    });
    const result = await runPipeline({
      scenarioId: 's1-closing-date',
      contract: pdfScenario!.text[0],
      amendments: pdfScenario!.text.slice(1),
      pdfDocuments,
      llm: fakeLlm('s1-closing-date', false, true),
      modelExtract: 'fake-extract',
      modelExplain: 'fake-explain',
    });

    expect(result.versions[0]?.terms.salesPriceCents).toMatchObject({ value: null, status: 'unclear', reading: 'disagree' });
    expect(result.versions[0]?.terms.salesPriceCents.citations.map((citation) => citation.source?.method).sort()).toEqual(['acroform', 'page_text']);
    const review = result.findings.find((finding) => finding.id === 'PDF-base-salesPriceCents');
    expect(review?.severity).toBe('review');
    expect(review?.plainLanguage).toContain('413,000');
    expect(review?.plainLanguage).toContain('412,500');
  });

  it('retains values with unverified citations and preserves missing terms as null', async () => {
    const contract = await readFixture('s1-closing-date', '01-contract.txt');
    const result = await extractTerms(contract, fakeLlm('s1-closing-date', true), { model: 'fake-extract' });
    expect(result.terms.effectiveDate.value).toBe('2026-08-01');
    expect(result.terms.effectiveDate.citations[0]?.verified).toBe(false);
    expect(result.terms.effectiveDate.confidence).toBe('medium');
    expect(result.terms.optionFeeCents.value).toBeNull();
    expect(result.terms.optionFeeCents.status).toBe('not_specified');
    expect(result.warnings.some((warning) => warning.includes('Unverified citation'))).toBe(true);
  });
});

function fakeLlm(scenarioId: string, invalidEffectiveCitation = false, concisePdfCitations = false): LlmCall {
  return async (request) => {
    if (request.system.startsWith('You explain')) {
      return { content: JSON.stringify({
        findings: ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10']
          .map((id) => ({ id, plainLanguage: 'This may affect the timing or terms of closing.' })),
        extra: [],
      }) };
    }

    if (request.user.includes('CURRENT TERMS (JSON):')) return { content: amendmentResponse(scenarioId, concisePdfCitations) };
    const isS1 = scenarioId === 's1-closing-date';
    const clause9 = isS1 ? 'Closing Date: on or before September 15, 2026.' : scenarioId === 's2-price-financing-mismatch'
      ? 'Closing Date: September 15, 2026.' : 'Closing Date: September 14, 2026.';
    const salesQuote = '$412,500';
    const cashQuote = '$82,500';
    const financedQuote = '$330,000';
    const optionClause = isS1 ? '10' : '9';
    const optionQuote = 'Option period ends seven calendar days after the Effective Date.';

    if (request.user.includes('effectiveDate, closingDate, possession')) {
      return { content: JSON.stringify({
        effectiveDate: cited('August 1, 2026', 'August 1, 2026', 'clause 3', invalidEffectiveCitation ? 'No source text matches.' : 'Effective Date: August 1, 2026.'),
        closingDate: cited(clause9.replace('Closing Date: ', '').replace('.', ''), clause9, '9', clause9),
        possession: isS1 ? cited('At Closing', 'Possession: at closing.', 'clause 10', 'Possession: at closing.') : absentWithPlaceholder(),
      }) };
    }
    if (request.user.includes('salesPriceCents, cashPortionCents')) {
      return { content: JSON.stringify({
        salesPriceCents: cited('$412,500.00', '$412,500.00', 'clause 5', salesQuote),
        cashPortionCents: cited('$82,500.00', '$82,500.00', 'clause 5', cashQuote),
        financedPortionCents: cited('$330,000.00', '$330,000.00', 'clause 5', financedQuote),
        earnestMoneyCents: absent(), optionFeeCents: absent(), sellerConcessionsCents: absent(),
      }) };
    }
    if (request.user.includes('financingType, financingApprovalDeadline')) {
      return { content: JSON.stringify({ financingType: absent(), financingApprovalDeadline: absent() }) };
    }
    if (request.user.includes('optionPeriod, repairCapCents')) {
      return { content: JSON.stringify({ optionPeriod: cited('seven calendar days after the Effective Date', optionQuote, `clause ${optionClause}`, optionQuote), repairCapCents: absent() }) };
    }
    if (request.user.includes('titlePolicyPaidBy, surveyPaidBy')) {
      return { content: JSON.stringify({ titlePolicyPaidBy: absent(), surveyPaidBy: absent(), hasHoa: absent(), specialProvisions: absent() }) };
    }
    throw new Error(`Unexpected fake LLM request: ${request.user.slice(0, 100)}`);
  };
}

function amendmentResponse(scenarioId: string, concisePdfCitations = false): string {
  const changes = scenarioId === 's1-closing-date'
    ? [{ fieldPath: 'closingDate', claimedBefore: 'September 15, 2026', after: 'September 25, 2026', citation: { clause: 'clause 1', quote: concisePdfCitations ? 'September 25' : 'The parties agree the Closing Date is changed from September 15, 2026 to September 25, 2026.' }, confidence: 'high' }]
    : scenarioId === 's2-price-financing-mismatch'
      ? [{ fieldPath: 'salesPriceCents', claimedBefore: '$412,500.00', after: '$422,500.00', citation: { clause: 'clause 1', quote: 'The Sales Price is changed to $422,500.00. The cash portion and financed portion are unchanged.' }, confidence: 'high' }]
      : [{ fieldPath: 'optionPeriod', claimedBefore: 'seven calendar days after the Effective Date', after: 'forty-five calendar days after the Effective Date', citation: { clause: 'clause 1', quote: 'The option period is extended to forty-five calendar days after the Effective Date. The Closing Date remains September 14, 2026.' }, confidence: 'high' }];
  return JSON.stringify({ changes, unmappedChanges: [] });
}

function cited(value: unknown, raw: string, clause: string, quote: string) {
  return { value, raw, status: 'specified', confidence: 'high', citations: [{ clause, quote }] };
}

function absent() {
  return { value: null, raw: null, status: 'not_specified', confidence: 'low', citations: [] };
}

function absentWithPlaceholder() {
  return { value: 'other', raw: null, status: 'not_specified', confidence: 'low', citations: [] };
}

async function readFixture(scenarioId: string, file: string): Promise<string> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  return fs.readFile(path.join(process.cwd(), 'fixtures', 'scenarios', scenarioId, file), 'utf8');
}
