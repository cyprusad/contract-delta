import type { AnalysisResult, DealTerms, TermDiff } from '@/lib/types';
import { scoreExplanations } from '@/lib/explanationScoring';

export type FieldOutcome = 'correct' | 'wrong' | 'missed' | 'hallucinated';
export type ExpectedScenario = {
  scenarioId: string;
  base: Record<string, unknown>;
  amendments: { index: number; changes: { fieldPath: string; after: unknown }[]; unmapped: string[]; noSubstantiveChange: boolean }[];
  expectedRules: string[];
  forbiddenRules: string[];
  mustCite: { fieldPath: string; quoteContains: string }[];
};

export function valueEquals(expected: unknown, actual: unknown): boolean {
  if (typeof expected === 'string' && typeof actual === 'string') return expected.trim().toLocaleLowerCase() === actual.trim().toLocaleLowerCase();
  if (typeof expected === 'number' || typeof actual === 'number') return typeof expected === 'number' && typeof actual === 'number' && Number.isInteger(expected) && Number.isInteger(actual) && expected === actual;
  if (typeof expected === 'boolean' || typeof actual === 'boolean') return expected === actual;
  if (expected === null || actual === null) return expected === actual;
  if (Array.isArray(expected) || Array.isArray(actual)) {
    return Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length
      && expected.every((item, index) => valueEquals(item, actual[index]));
  }
  if (isRecord(expected) || isRecord(actual)) {
    if (!isRecord(expected) || !isRecord(actual)) return false;
    const keys = Object.keys(expected);
    return keys.every((key) => Object.hasOwn(actual, key) && valueEquals(expected[key], actual[key]));
  }
  return expected === actual;
}

export function classifyBaseField(expected: unknown, actual: DealTerms[keyof DealTerms]): FieldOutcome {
  if (isRecord(expected) && (expected.status === 'not_specified' || expected.status === 'unclear')) {
    return actual.value !== null && actual.status === 'specified' ? 'hallucinated' : actual.status === expected.status ? 'correct' : 'wrong';
  }
  if (actual.value === null) return 'missed';
  return valueEquals(expected, actual.value) ? 'correct' : 'wrong';
}

export function scoreScenario(result: AnalysisResult, expected: ExpectedScenario, sourceDocuments: string[]): Record<string, unknown> {
  const baseTerms = result.versions[0]?.terms;
  const base: Record<FieldOutcome, number> = { correct: 0, wrong: 0, missed: 0, hallucinated: 0 };
  if (baseTerms) {
    for (const [field, value] of Object.entries(expected.base)) {
      const outcome = classifyBaseField(value, baseTerms[field as keyof DealTerms]);
      base[outcome] += 1;
    }
  }

  let truePositives = 0; let falsePositives = 0; let falseNegatives = 0; let correctAmendedValues = 0;
  for (const amendment of expected.amendments) {
    const diff = result.diffs.find((item) => item.fromIndex === amendment.index - 1 && item.toIndex === amendment.index);
    const actualItems = diff?.items ?? [];
    const actualFields = new Set(actualItems.map((item) => item.fieldPath));
    const expectedFields = new Set(amendment.changes.map((item) => item.fieldPath));
    for (const wanted of amendment.changes) {
      if (!actualFields.has(wanted.fieldPath as keyof DealTerms)) { falseNegatives += 1; continue; }
      truePositives += 1;
      const actual = actualItems.find((item) => item.fieldPath === wanted.fieldPath);
      if (actual && valueEquals(wanted.after, actual.after)) correctAmendedValues += 1;
    }
    for (const actual of actualFields) if (!expectedFields.has(actual)) falsePositives += 1;
    for (const phrase of amendment.unmapped) {
      if (!result.unmapped.some((item) => item.amendmentIndex === amendment.index && item.description.toLocaleLowerCase().includes(phrase.toLocaleLowerCase()))) falseNegatives += 1;
      else truePositives += 1;
    }
    for (const item of result.unmapped.filter((entry) => entry.amendmentIndex === amendment.index)) {
      if (!amendment.unmapped.some((phrase) => item.description.toLocaleLowerCase().includes(phrase.toLocaleLowerCase()))) falsePositives += 1;
    }
  }

  const allCitations = collectCitations(result);
  const citationValidity = allCitations.length ? allCitations.filter((citation) => citation.verified).length / allCitations.length : 0;
  const mustCite = expected.mustCite.map((check) => {
    const candidates: TermDiff[] = result.diffs.flatMap((diff) => diff.items).filter((item) => item.fieldPath === check.fieldPath);
    const unmappedMatch = check.fieldPath === 'unmapped' && result.unmapped.some((item) => item.citation.quote.toLocaleLowerCase().includes(check.quoteContains.toLocaleLowerCase()));
    return unmappedMatch || candidates.some((item) => item.citations.some((citation) => citation.verified && citation.quote.toLocaleLowerCase().includes(check.quoteContains.toLocaleLowerCase())));
  });
  const findingIds = new Set(result.findings.map((finding) => finding.id));
  const expectedRulesPassed = expected.expectedRules.every((id) => findingIds.has(id));
  const forbiddenRulesPassed = expected.forbiddenRules.every((id) => !findingIds.has(id));
  const expectedUnmappedCount = expected.amendments.reduce((sum, item) => sum + item.unmapped.length, 0);
  const unmappedPrecision = result.unmapped.length === 0 ? expectedUnmappedCount === 0 ? 1 : 0 : expectedUnmappedCount / result.unmapped.length;
  const noSubstantiveChangePassed = expected.amendments.filter((item) => item.noSubstantiveChange).every((amendment) =>
    !result.diffs.some((diff) => diff.toIndex === amendment.index && diff.items.length > 0)
      && !result.unmapped.some((item) => item.amendmentIndex === amendment.index));
  const explanationChecks = scoreExplanations(result.findings, result.diffs.flatMap((diff) => diff.items));

  return {
    scenarioId: expected.scenarioId,
    base,
    changes: { truePositives, falsePositives, falseNegatives, valueAccuracy: truePositives ? correctAmendedValues / truePositives : 1 },
    unmappedPrecision: Math.max(0, Math.min(1, unmappedPrecision)),
    noSubstantiveChangePassed,
    explanationChecks,
    citationValidity,
    mustCitePassed: mustCite.every(Boolean),
    mustCiteCount: mustCite.length,
    expectedRulesPassed,
    forbiddenRulesPassed,
    rulesPassed: expectedRulesPassed && forbiddenRulesPassed,
    failedStages: result.warnings.filter((warning) => /failed after/i.test(warning)).length,
    validRun: !result.warnings.some((warning) => /failed after/i.test(warning)),
    latencyMs: result.meta.ms,
    tokens: result.meta.tokens,
    costUsd: result.meta.costUsd ?? 0,
    warnings: result.warnings,
    sourceDocumentCount: sourceDocuments.length,
  };
}

function collectCitations(result: AnalysisResult): AnalysisResult['versions'][number]['terms'][keyof DealTerms]['citations'] {
  const citations = result.versions.flatMap((version) => Object.values(version.terms).flatMap((term) => term.citations));
  citations.push(...result.diffs.flatMap((diff) => diff.items.flatMap((item) => item.citations)));
  citations.push(...result.findings.flatMap((finding) => finding.citations));
  const seen = new Set<string>();
  return citations.filter((citation) => {
    const key = `${citation.clause}\n${citation.quote}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
