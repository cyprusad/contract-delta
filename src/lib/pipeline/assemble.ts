import type { AnalysisResult, DealTerms, Finding, TermDiff, Unmapped } from '@/lib/types';
import type { AmendmentConflict } from './applyAmendment';
import { resolveDate } from '@/lib/dates';
import { DAY_COUNTING_POLICY } from '@/config/dayCounting';

export type PipelineVersion = { label: string; terms: DealTerms };
export type PipelineDiff = { fromIndex: number; toIndex: number; items: TermDiff[] };

export function assembleAnalysis(input: {
  scenarioId: string;
  versions: PipelineVersion[];
  diffs: PipelineDiff[];
  findings: Finding[];
  unmapped: Unmapped[];
  conflicts: AmendmentConflict[];
  warnings: string[];
  meta: AnalysisResult['meta'];
}): AnalysisResult {
  const findings = [...input.findings];
  const timeline = input.versions.map(({ terms }, versionIndex) => {
    const effectiveDate = terms.effectiveDate.status === 'specified' ? terms.effectiveDate.value : null;
    const closing = resolveDate(terms.closingDate.status === 'specified' ? terms.closingDate.value : null, { effectiveDate }, DAY_COUNTING_POLICY);
    const option = resolveDate(terms.optionPeriod.status === 'specified' ? terms.optionPeriod.value : null, { effectiveDate, closingDate: closing.iso }, DAY_COUNTING_POLICY);
    const financing = resolveDate(terms.financingApprovalDeadline.status === 'specified' ? terms.financingApprovalDeadline.value : null, { effectiveDate, closingDate: closing.iso }, DAY_COUNTING_POLICY);
    return {
      versionIndex,
      events: [
        { key: 'effectiveDate', label: 'Effective date', iso: effectiveDate, ...(effectiveDate ? {} : { reason: 'Effective date is not specified.' }) },
        { key: 'optionPeriod', label: 'Option end', iso: option.iso, ...(option.reason ? { reason: option.reason } : {}) },
        { key: 'financingApprovalDeadline', label: 'Financing approval', iso: financing.iso, ...(financing.reason ? { reason: financing.reason } : {}) },
        { key: 'closingDate', label: 'Closing', iso: closing.iso, ...(closing.reason ? { reason: closing.reason } : {}) },
      ],
    };
  });

  if (input.conflicts.length > 0 && !findings.some((finding) => finding.id === 'R10')) {
    findings.push({
      id: 'R10', severity: 'review', source: 'rule', title: 'Amendment needs human review',
      plainLanguage: 'This may mean the amendment assumes a different current value; review the cited wording.',
      affectedParties: ['buyer', 'seller'], relatedFields: input.conflicts.map((conflict) => conflict.fieldPath),
      citations: input.conflicts.map((conflict) => conflict.citation),
    });
  }

  return {
    scenarioId: input.scenarioId,
    versions: input.versions,
    diffs: input.diffs,
    findings,
    unmapped: input.unmapped,
    timeline,
    warnings: input.warnings,
    meta: input.meta,
  };
}
