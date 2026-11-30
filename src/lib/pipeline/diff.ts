import type { Confidence, DealTerms, TermDiff } from '@/lib/types';

export function diffStates(before: DealTerms, after: DealTerms): TermDiff[] {
  const diffs: TermDiff[] = [];
  for (const fieldPath of Object.keys(before) as (keyof DealTerms)[]) {
    const oldTerm = before[fieldPath];
    const newTerm = after[fieldPath];
    const oldSpecified = oldTerm.status === 'specified' && oldTerm.value !== null;
    const newSpecified = newTerm.status === 'specified' && newTerm.value !== null;
    const beforeValue = oldTerm.value;
    const afterValue = newTerm.value;
    if (valuesEqual(beforeValue, afterValue) && oldTerm.status === newTerm.status) continue;
    if (!oldSpecified && !newSpecified) continue;

    const changeType = !oldSpecified ? 'added' : !newSpecified ? 'removed' : 'modified';
    diffs.push({
      fieldPath,
      changeType,
      before: beforeValue,
      after: afterValue,
      citations: [...oldTerm.citations, ...newTerm.citations],
      confidence: lowerConfidence(oldTerm.confidence, newTerm.confidence),
    });
  }
  return diffs;
}

function valuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function lowerConfidence(left: Confidence, right: Confidence): Confidence {
  if (left === 'low' || right === 'low') return 'low';
  if (left === 'medium' || right === 'medium') return 'medium';
  return 'high';
}
