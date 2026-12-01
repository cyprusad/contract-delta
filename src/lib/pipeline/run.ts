import type { AnalysisResult, DealTerms, Finding, Unmapped } from '@/lib/types';
import type { LlmCall } from '@/lib/llm';
import { diffStates } from './diff';
import { extractTerms } from './extractTerms';
import { extractAmendment, toUnmapped } from './extractAmendment';
import { applyAmendment, type AmendmentConflict } from './applyAmendment';
import { runRules } from '@/lib/rules';
import { explain } from './explain';
import { assembleAnalysis } from './assemble';
import { PROMPT_VERSION } from '@/lib/prompts';
import type { SourceDocument } from '@/lib/documents/types';
import { reconcilePdfTerms } from '@/lib/documents/extractReading';

export type RunPipelineInput = {
  scenarioId: string;
  contract: string;
  amendments: string[];
  llm: LlmCall;
  modelExtract: string;
  modelExplain: string;
  onProgress?: (progress: PipelineProgress) => void;
  pdfDocuments?: Array<{ id: string; text: SourceDocument; form: SourceDocument }>;
};

export type PipelineProgress = {
  stage: 'extracting' | 'amending' | 'explaining';
  completed: number;
  total: number;
  message: string;
};

export async function runPipeline(input: RunPipelineInput): Promise<AnalysisResult> {
  const startedAt = Date.now();
  input.onProgress?.({ stage: 'extracting', completed: 0, total: 5, message: 'Extracting contract terms' });
  const extraction = await extractTerms(input.contract, input.llm, {
    model: input.modelExtract,
    onSectionComplete: (completed, total) => input.onProgress?.({ stage: 'extracting', completed, total, message: 'Extracting contract terms' }),
  });
  const warnings = [...extraction.warnings];
  const reconciliationFindings: Finding[] = [];
  const contractPair = input.pdfDocuments?.[0];
  const contractReconciliation = contractPair
    ? reconcilePdfTerms(contractPair.form, contractPair.text, extraction.terms)
    : null;
  if (contractReconciliation) warnings.push(...contractReconciliation.reading.warnings);
  if (contractReconciliation) reconciliationFindings.push(...pdfReviewFindings(contractReconciliation.reading, 'base'));
  const initialTerms = contractReconciliation?.terms as DealTerms | undefined ?? extraction.terms;
  const versions: { label: string; terms: DealTerms }[] = [{ label: 'Original contract', terms: initialTerms }];
  const diffs: { fromIndex: number; toIndex: number; items: ReturnType<typeof diffStates> }[] = [];
  const unmapped: Unmapped[] = [];
  const conflicts: AmendmentConflict[] = [];
  const accumulatedFindings: Finding[][] = [];
  let current = initialTerms;
  let explanationCost = 0;
  let totalCost = extraction.meta.costUsd ?? 0;
  let totalTokens = extraction.meta.tokens;

  for (const [index, amendment] of input.amendments.entries()) {
    input.onProgress?.({ stage: 'amending', completed: index, total: input.amendments.length, message: `Reading Amendment ${index + 1} of ${input.amendments.length}` });
    const result = await extractAmendment(amendment, current, input.llm, { model: input.modelExtract });
    warnings.push(...result.warnings);
    totalTokens += result.meta.tokens;
    totalCost += result.meta.costUsd ?? 0;
    unmapped.push(...toUnmapped(result.extraction, index + 1));
    const applied = applyAmendment(current, result.extraction);
    const amendmentPair = input.pdfDocuments?.[index + 1];
    if (amendmentPair) {
      const changedTerms: Partial<DealTerms> = {};
      for (const change of result.extraction.changes) {
        const field = change.fieldPath;
        (changedTerms as Record<string, unknown>)[field] = applied.terms[field];
      }
      const reconciliation = reconcilePdfTerms(amendmentPair.form, amendmentPair.text, changedTerms);
      Object.assign(applied.terms, reconciliation.terms);
      warnings.push(...reconciliation.reading.warnings);
      reconciliationFindings.push(...pdfReviewFindings(reconciliation.reading, `amendment-${index + 1}`));
    }
    warnings.push(...applied.warnings);
    conflicts.push(...applied.conflicts);
    diffs.push({ fromIndex: index, toIndex: index + 1, items: diffStates(current, applied.terms) });
    const label = `Amendment ${index + 1}`;
    versions.push({ label, terms: applied.terms });
    const stepFindings = runRules(current, applied.terms, diffs[diffs.length - 1].items, {
      conflicts: applied.conflicts,
      unmapped: toUnmapped(result.extraction, index + 1),
    });
    accumulatedFindings.push(stepFindings);
    current = applied.terms;
  }

  const findings: Finding[] = accumulatedFindings.flat();
  const finalIndex = versions.length - 1;
  if (finalIndex > 1) diffs.push({ fromIndex: 0, toIndex: finalIndex, items: diffStates(versions[0].terms, current) });
  const cumulativeItems = diffs.filter((diff) => diff.fromIndex === 0 && diff.toIndex === finalIndex).flatMap((diff) => diff.items);
  input.onProgress?.({ stage: 'explaining', completed: 0, total: 1, message: 'Explaining findings' });
  const explained = await explain(findings, cumulativeItems, input.llm, { model: input.modelExplain });
  input.onProgress?.({ stage: 'explaining', completed: 1, total: 1, message: 'Analysis complete' });
  warnings.push(...explained.warnings);
  totalTokens += explained.meta.tokens;
  explanationCost += explained.meta.costUsd ?? 0;
  totalCost += explanationCost;

  const analysis = assembleAnalysis({
    scenarioId: input.scenarioId,
    versions,
    diffs,
    findings: [...explained.findings, ...reconciliationFindings],
    unmapped,
    conflicts,
    warnings,
    meta: {
      modelExtract: extraction.meta.model,
      modelExplain: explained.meta.model,
      tokens: totalTokens,
      ...(totalCost ? { costUsd: totalCost } : {}),
      ms: Date.now() - startedAt,
      promptVersion: PROMPT_VERSION,
    },
  });
  if (input.pdfDocuments) {
    const analyzedFields = new Set<string>();
    for (const document of input.pdfDocuments) {
      const mapping = reconcilePdfTerms(document.form, document.text, {}).reading;
      for (const source of Object.values(mapping.sources).flat()) {
        if (source.fieldName) analyzedFields.add(`${document.id}:${source.fieldName}`);
      }
    }
    analysis.sources = input.pdfDocuments.map(({ id, text, form }) => ({
      documentId: id,
      filename: text.fileName,
      formId: form.formId === 'unknown' ? null : form.formId,
      formVersion: form.formVersion,
      pages: text.pages.map((page) => ({
        page: page.n,
        status: page.status,
        imageUrl: `/trec-pages/${encodeURIComponent(input.scenarioId)}/${id === 'amendment-1' ? 'amendment' : encodeURIComponent(id)}-p${String(page.n).padStart(2, '0')}.png`,
      })),
    }));
    analysis.coverage = {
      analyzedFields: analyzedFields.size,
      totalFields: input.pdfDocuments.reduce((sum, document) => sum + document.form.fields.length, 0),
      pagesParsed: input.pdfDocuments.reduce((sum, document) => sum + document.text.pages.filter((page) => page.status === 'parsed').length, 0),
      pagesNeedReview: input.pdfDocuments.reduce((sum, document) => sum + document.text.pages.filter((page) => page.status !== 'parsed').length, 0),
    };
  }
  return analysis;
}

function pdfReviewFindings(reading: NonNullable<ReturnType<typeof reconcilePdfTerms>>['reading'], scope: string): Finding[] {
  return reading.coverage.disagreements.flatMap((fieldName) => {
    const fieldPath = fieldName as keyof DealTerms;
    const term = reading.terms[fieldPath];
    if (!term) return [];
    return [{
      id: `PDF-${scope}-${fieldPath}`,
      severity: 'review',
      source: 'rule',
      title: `PDF readings disagree on ${fieldPath}`,
      plainLanguage: 'The form field and independent page-text reading do not match.',
      affectedParties: [],
      relatedFields: [fieldPath],
      citations: term.citations,
      suggestedAction: 'Compare both highlighted readings on the source PDF page and confirm the intended value.',
    }];
  });
}

