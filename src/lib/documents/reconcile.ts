import type { Cited, DealTerms } from '../types';
import type { Reading, SourceRef } from './types';

export type ReconciledReading = {
  terms: Partial<DealTerms>;
  sources: Record<string, SourceRef[]>;
  coverage: { mapped: string[]; missing: string[]; disagreements: string[] };
  warnings: string[];
};

/** Keep disagreements explicit and unresolved for human review. */
export function reconcileReadings(a: Reading, b: Reading): ReconciledReading {
  const terms: Partial<DealTerms> = {};
  const sources: Record<string, SourceRef[]> = {};
  const mapped: string[] = [];
  const missing: string[] = [];
  const disagreements: string[] = [];
  const warnings = [...a.warnings, ...b.warnings];
  const keys = new Set([...Object.keys(a.terms), ...Object.keys(b.terms)]) as Set<keyof DealTerms>;

  for (const key of keys) {
    const left = a.terms[key] as Cited<unknown> | undefined;
    const right = b.terms[key] as Cited<unknown> | undefined;
    const sourceRefs = [...(a.sources[key] ?? []), ...(b.sources[key] ?? [])];
    if (sourceRefs.length) sources[key] = dedupeSources(sourceRefs);
    if (!left || left.value === null) {
      if (!right || right.value === null) { missing.push(key); continue; }
      (terms as Record<string, unknown>)[key] = right;
      mapped.push(key);
      continue;
    }
    if (!right || right.value === null) {
      (terms as Record<string, unknown>)[key] = left;
      mapped.push(key);
      continue;
    }
    if (sameValue(left.value, right.value)) {
      (terms as Record<string, unknown>)[key] = {
        ...left,
        citations: dedupeCitations([...left.citations, ...right.citations]),
        confidence: left.confidence === 'low' || right.confidence === 'low'
          ? 'low' : left.confidence === 'medium' || right.confidence === 'medium' ? 'medium' : 'high',
      };
      mapped.push(key);
    } else {
      (terms as Record<string, unknown>)[key] = {
        value: null,
        raw: `AcroForm: ${left.raw ?? String(left.value)} | page text: ${right.raw ?? String(right.value)}`,
        status: 'unclear',
        confidence: 'low',
        citations: dedupeCitations([...left.citations, ...right.citations]),
      };
      disagreements.push(key);
    }
  }
  if (disagreements.length) warnings.push(`PDF reading paths disagree on: ${disagreements.join(', ')}. Human review is required.`);
  return { terms, sources, coverage: { mapped, missing, disagreements }, warnings };
}

function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function dedupeSources(values: SourceRef[]): SourceRef[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = `${value.documentId}|${value.page}|${value.method}|${value.fieldName ?? ''}|${JSON.stringify(value.bbox ?? null)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dedupeCitations<T extends { clause: string; quote: string; source?: SourceRef }>(values: T[]): T[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = `${value.clause}|${value.quote}|${value.source?.documentId ?? ''}|${value.source?.page ?? ''}|${value.source?.method ?? ''}|${value.source?.fieldName ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
