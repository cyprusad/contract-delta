import { extractTerms, type ExtractTermsOptions } from '../pipeline/extractTerms';
import type { LlmCall } from '../llm';
import type { Citation, Cited, DealTerms } from '../types';
import type { Reading, SourceDocument, SourceRef } from './types';
import { mapAcroForm } from './mapAcroForm';
import { reconcileReadings, type ReconciledReading } from './reconcile';
import { toClauseText } from './toClauseText';

export type PdfContractExtraction = {
  document: SourceDocument;
  acroForm: Reading;
  pageText: Reading;
  reconciled: ReconciledReading;
  warnings: string[];
  model: string;
};

/** Reconcile one extracted text reading with the independently parsed AcroForm values. */
export function reconcilePdfTerms(
  formDocument: SourceDocument,
  textDocument: SourceDocument,
  textTerms: Partial<DealTerms>,
): { terms: Partial<DealTerms>; reading: ReconciledReading } {
  const formReading = refineAcroFormValueBoxes(mapAcroForm(formDocument), textDocument);
  const pageReading = attachTextSources(textDocument, textTerms, []);
  const reading = reconcileReadings(formReading, pageReading);
  return { terms: { ...textTerms, ...reading.terms }, reading };
}

/** Keep AcroForm values authoritative while tightening their boxes to the visible value text. */
export function refineAcroFormValueBoxes(reading: Reading, textDocument: SourceDocument): Reading {
  const terms: Partial<DealTerms> = {};
  const sources: Reading['sources'] = {};
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  for (const key of Object.keys(reading.terms) as Array<keyof DealTerms>) {
    const term = reading.terms[key] as Cited<unknown> | undefined;
    if (!term) continue;
    const citations = term.citations.map((citation) => {
      const source = citation.source;
      if ((key !== 'earnestMoneyCents' && key !== 'optionFeeCents') || !source || source.method !== 'acroform' || !source.bbox) return citation;
      const target = normalize(citation.quote);
      const page = textDocument.pages.find((item) => item.n === source.page);
      if (!target || !page) return citation;
      const candidates = page.blocks.filter((block) => {
        const text = normalize(block.text);
        return text === target;
      });
      if (!candidates.length) return citation;
      const center = { x: source.bbox.x + source.bbox.w / 2, y: source.bbox.y + source.bbox.h / 2 };
      candidates.sort((left, right) => {
        const distance = (block: typeof left) => Math.hypot(
          block.bbox.x + block.bbox.w / 2 - center.x,
          block.bbox.y + block.bbox.h / 2 - center.y,
        );
        return distance(left) - distance(right);
      });
      return { ...citation, source: { ...source, bbox: candidates[0].bbox } };
    });
    (terms as Record<string, unknown>)[key] = { ...term, citations };
    sources[key] = citations.flatMap((citation) => citation.source ? [citation.source] : []);
  }
  return { ...reading, terms, sources };
}

/** Run the existing text extractor on reconstructed page text, then reconcile with the independent AcroForm path. */
export async function extractPdfContract(
  document: SourceDocument,
  llm: LlmCall,
  options: ExtractTermsOptions,
): Promise<PdfContractExtraction> {
  const pageText = toClauseText(document);
  if (!pageText.trim()) {
    const acroForm = mapAcroForm(document);
    const empty: Reading = { terms: {}, sources: {}, warnings: ['No extractable page text is available for the independent text path.'] };
    return {
      document, acroForm, pageText: empty, reconciled: reconcileReadings(acroForm, empty),
      warnings: [...acroForm.warnings, ...empty.warnings], model: options.model,
    };
  }

  // Only page text is sent to the existing text pipeline; raw PDF bytes are never included.
  const extracted = await extractTerms(pageText, llm, options);
  const textReading = attachTextSources(document, extracted.terms, extracted.warnings);
  const acroForm = mapAcroForm(document);
  const reconciled = reconcileReadings(acroForm, textReading);
  return {
    document, acroForm, pageText: textReading, reconciled,
    warnings: [...extracted.warnings, ...reconciled.warnings],
    model: extracted.meta.model,
  };
}

function attachTextSources(document: SourceDocument, terms: Partial<DealTerms>, extractionWarnings: string[]): Reading {
  const sources: Reading['sources'] = {};
  const warnings = [...extractionWarnings];
  const clonedTerms: Partial<DealTerms> = {};
  for (const key of Object.keys(terms) as Array<keyof DealTerms>) {
    const cited = terms[key] as Cited<unknown> | undefined;
    if (!cited) continue;
    const refs = cited.citations.flatMap((citation) => {
      const found = locatePdfTextQuote(document, citation.quote);
      if (!found) {
        warnings.push(`Could not locate text citation for ${key} on a PDF page.`);
        return [];
      }
      return [found];
    });
    sources[key] = refs;
    (clonedTerms as Record<string, unknown>)[key] = {
      ...cited,
      citations: cited.citations.map((citation, index) => refs[index]
        ? { ...citation, source: refs[index] }
        : citation),
    };
  }
  return { terms: clonedTerms, sources, warnings };
}

export function locatePdfTextQuote(document: SourceDocument, quote: string): SourceRef | null {
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  const target = normalize(quote);
  if (!target) return null;
  for (const page of document.pages) {
    const best = bestTextBlock(page.blocks, target);
    for (const block of page.blocks) {
      const text = normalize(block.text);
      if (text.includes(target) || target.includes(text) && text.length > 12) {
        return { documentId: document.id, page: page.n, method: 'page_text', label: quote, bbox: block.bbox };
      }
    }
    const joined = normalize(page.blocks.map((block) => block.text).join(' '));
    if (joined.includes(target) || best) return { documentId: document.id, page: page.n, method: 'page_text', label: quote, ...(best ? { bbox: best.bbox } : {}) };
  }
  return null;
}

function bestTextBlock<T extends { text: string }>(blocks: T[], target: string): T | undefined {
  const tokens = target.split(' ').filter((token) => token.length >= 3 || /^\d{2,}$/.test(token));
  let best: T | undefined;
  let bestScore = 0;
  for (const block of blocks) {
    const text = block.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
    const score = tokens.filter((token) => text.includes(token)).length;
    if (score > bestScore) { best = block; bestScore = score; }
  }
  return bestScore >= Math.min(2, tokens.length) ? best : undefined;
}

export function attachPdfTextCitation(document: SourceDocument, citation: Citation): Citation {
  const source = locatePdfTextQuote(document, citation.quote);
  return source ? { ...citation, source } : citation;
}
