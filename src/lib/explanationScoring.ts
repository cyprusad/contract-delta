import type { Finding, TermDiff } from '@/lib/types';

const BANNED_LEGAL_PHRASES = [
  /\blegally\b/i,
  /\bvoid(?:able)?\b/i,
  /\bguaranteed\b/i,
  /\byou must\b/i,
  /\bmust (?:pay|comply|close|perform)\b/i,
  /\bbreach(?:es|ed)?\b/i,
  /\bhas the right to\b/i,
];

const RELATED_FIELD_LABELS: Partial<Record<keyof import('@/lib/types').DealTerms, string[]>> = {
  effectiveDate: ['effective date'],
  closingDate: ['closing date', 'closing'],
  possession: ['possession'],
  salesPriceCents: ['sales price', 'purchase price'],
  cashPortionCents: ['cash portion', 'cash amount'],
  financedPortionCents: ['financed portion', 'financed amount', 'loan amount'],
  earnestMoneyCents: ['earnest money'],
  optionFeeCents: ['option fee'],
  sellerConcessionsCents: ['seller concessions', 'seller contribution'],
  optionPeriod: ['option period', 'option end'],
  financingType: ['financing type', 'loan type'],
  financingApprovalDeadline: ['financing approval deadline', 'approval deadline'],
  repairCapCents: ['repair cap'],
  titlePolicyPaidBy: ['title policy'],
  surveyPaidBy: ['survey'],
  hasHoa: ['hoa', 'homeowners association'],
  specialProvisions: ['special provisions'],
};

export type ExplanationScore = {
  findingCount: number;
  checkedFindingCount: number;
  ungroundedNumbers: number;
  legalConclusionFindings: number;
  overLengthFindings: number;
  missingRelatedFieldFindings: number;
  passed: boolean;
};

/** Deterministic, conservative checks for explanation text; this is not an LLM judge. */
export function scoreExplanations(findings: Finding[], diffs: TermDiff[], maxLength = 400): ExplanationScore {
  const support = normalizeText(JSON.stringify({
    findings: findings.map(({ plainLanguage: _plainLanguage, ...finding }) => finding),
    diffs,
  }));
  let ungroundedNumbers = 0;
  let legalConclusionFindings = 0;
  let overLengthFindings = 0;
  let missingRelatedFieldFindings = 0;
  let checkedFindingCount = 0;

  for (const finding of findings) {
    const text = finding.plainLanguage;
    if (!text.trim()) continue;
    checkedFindingCount += 1;
    const supportForFinding = normalizeText(JSON.stringify({
      title: finding.title,
      relatedFields: finding.relatedFields,
      citations: finding.citations,
      diffs: diffs.filter((diff) => finding.relatedFields.includes(diff.fieldPath)),
      findings: support,
    }));
    for (const token of numericTokens(text)) {
      if (!supportForFinding.includes(token)) ungroundedNumbers += 1;
    }
    if (BANNED_LEGAL_PHRASES.some((pattern) => pattern.test(text))) legalConclusionFindings += 1;
    if (text.length > maxLength) overLengthFindings += 1;
    const labels = finding.relatedFields.flatMap((field) => RELATED_FIELD_LABELS[field] ?? []);
    if (!labels.length || !labels.some((label) => normalizeText(text).includes(normalizeText(label)))) {
      missingRelatedFieldFindings += 1;
    }
  }

  return {
    findingCount: findings.length,
    checkedFindingCount,
    ungroundedNumbers,
    legalConclusionFindings,
    overLengthFindings,
    missingRelatedFieldFindings,
    passed: ungroundedNumbers === 0 && legalConclusionFindings === 0
      && overLengthFindings === 0 && missingRelatedFieldFindings === 0,
  };
}

function numericTokens(text: string): string[] {
  return (text.match(/\b\d+(?:,\d{3})*(?:\.\d+)?\b/g) ?? [])
    .map((token) => token.replaceAll(',', ''));
}

function normalizeText(text: string): string {
  return text.toLocaleLowerCase('en-US').replaceAll(',', '').replace(/\s+/g, ' ');
}
