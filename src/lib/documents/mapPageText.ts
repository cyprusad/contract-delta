import { parseDateTermExpression } from '../dates';
import { parseMoneyToCents } from '../money';
import type { Cited, DealTerms } from '../types';
import type { Reading, SourceDocument, SourceRef } from './types';
import { toClauseText } from './toClauseText';
import { TREC_20_19_2026_05_04 } from './mappings/trec-20-19-2026-05-04';
import { TREC_39_11_2026_05_04 } from './mappings/trec-39-11-2026-05-04';

/** Deterministic text-only reader for the key structured fields in TREC 20-19 and 39-11. */
export function mapPageText(document: SourceDocument): Reading {
  const terms: Partial<DealTerms> = {};
  const sources: Reading['sources'] = {};
  const warnings: string[] = [];
  const lines = splitPageLines(toClauseText(document));
  if (document.formId === '20-19' && document.formVersion === TREC_20_19_2026_05_04.formVersion) {
    mapContractText(document, lines, terms, sources, warnings);
  } else if (document.formId === '39-11' && document.formVersion === TREC_39_11_2026_05_04.formVersion) {
    mapAmendmentText(document, lines, terms, sources, warnings);
  } else warnings.push(`No page-text mapping is available for TREC ${document.formId} revision ${document.formVersion ?? 'unknown'}.`);
  return { terms, sources, warnings };
}

function mapContractText(
  document: SourceDocument,
  lines: PageLine[],
  terms: Partial<DealTerms>,
  sources: Reading['sources'],
  warnings: string[],
): void {
  const amountTargets = [
    ['cashPortionCents', 'Cash portion of Sales Price payable by Buyer at closing'],
    ['financedPortionCents', 'Sum of all financing described in the attached'],
    ['salesPriceCents', 'Sales Price (Sum of A and B)'],
  ] as const;
  for (const [term, label] of amountTargets) {
    const index = lines.findIndex((line) => line.text.includes(label));
    if (index < 0) continue;
    const nearby = lines.slice(Math.max(0, index - 1), Math.min(lines.length, index + 3));
    const amountLine = nearby.find((line) => line.text.includes(label) && moneyValues(line.text).length)
      ?? nearby.find((line) => moneyValues(line.text).length);
    const raw = amountLine ? moneyValues(amountLine.text).at(-1) : undefined;
    const cents = raw ? parseMoneyToCents(raw) : null;
    if (!amountLine || cents === null) continue;
    const citation = textCitation(document, amountLine.page, label, amountLine.text, raw!);
    terms[term] = cited(cents, citation);
    sources[term] = [citation.source];
  }

  const dateLine = lines.find((line) => line.text.includes('The closing of the sale will be on or before'));
  const dateTerm = dateLine ? parseFormDate(dateLine.text) : null;
  if (dateLine && dateTerm) {
    const citation = textCitation(document, dateLine.page, 'Closing date', dateLine.text, `${dateTerm.raw}`);
    terms.closingDate = cited(dateTerm.term, citation);
    sources.closingDate = [citation.source];
  } else warnings.push('Page text did not contain a complete contract closing date.');

  const optionLine = lines.find((line) => line.text.includes('(Option Period)'));
  const dayMatch = optionLine && /\b(\d+)\s+days?\s+after\s+the\s+Effective Date\b/i.exec(optionLine.text);
  const option = dayMatch ? parseDateTermExpression(`${dayMatch[1]} calendar days after the Effective Date`) : null;
  if (optionLine && option?.kind === 'relative') {
    const citation = textCitation(document, optionLine.page, 'Option Period', optionLine.text, dayMatch![1]);
    terms.optionPeriod = cited(option, citation);
    sources.optionPeriod = [citation.source];
  }
}

function mapAmendmentText(
  document: SourceDocument,
  lines: PageLine[],
  terms: Partial<DealTerms>,
  sources: Reading['sources'],
  warnings: string[],
): void {
  const closingSelector = lines.find((line) => line.text.includes('The date in Paragraph 9 of the contract is changed to'));
  if (closingSelector && isSelectedSection(closingSelector.text, 3)) {
    const parsed = parseFormDate(closingSelector.text);
    if (parsed) {
      const citation = textCitation(document, closingSelector.page, 'Amended closing date', closingSelector.text, parsed.raw);
      terms.closingDate = cited(parsed.term, citation);
      sources.closingDate = [citation.source];
    } else warnings.push('The selected closing-date amendment has an incomplete date in page text.');
  }

  const priceSelector = lines.find((line) => line.text.includes('The Sales Price in Paragraph 3 of the contract is'));
  if (priceSelector && isSelectedSection(priceSelector.text, 1)) {
    const totalLine = lines.find((line) => line.text.includes('Sales Price (Sum of A and B)'));
    const raw = totalLine ? moneyValues(totalLine.text).at(-1) : undefined;
    const cents = raw ? parseMoneyToCents(raw) : null;
    if (totalLine && raw && cents !== null) {
      const citation = textCitation(document, totalLine.page, 'Amended sales price', totalLine.text, raw);
      terms.salesPriceCents = cited(cents, citation);
      sources.salesPriceCents = [citation.source];
    } else warnings.push('The selected sales-price amendment has no readable total in page text.');
  }

  const concessionSelector = lines.find((line) => line.text.includes('The amount in Paragraph 12A(1)(b)'));
  if (concessionSelector && isSelectedSection(concessionSelector.text, 4)) {
    const raw = moneyValues(concessionSelector.text).at(-1);
    const cents = raw ? parseMoneyToCents(raw) : null;
    if (raw && cents !== null) {
      const citation = textCitation(document, concessionSelector.page, 'Amended seller-paid expense cap', concessionSelector.text, raw);
      terms.sellerConcessionsCents = cited(cents, citation);
      sources.sellerConcessionsCents = [citation.source];
    }
  }

  const optionLine = lines.find((line) => /option period is extended to/i.test(line.text));
  const optionMatch = optionLine && /option period is extended to\s+(.+?)(?:\.|$)/i.exec(optionLine.text);
  const optionTerm = optionMatch ? parseDateTermExpression(optionMatch[1]) : null;
  if (optionLine && optionTerm) {
    const citation = textCitation(document, optionLine.page, 'Other Modifications · option period', optionLine.text, optionMatch![1]);
    terms.optionPeriod = cited(optionTerm, citation);
    sources.optionPeriod = [citation.source];
  }
}

type PageLine = { page: number; text: string };
function splitPageLines(text: string): PageLine[] {
  let page = 0;
  const lines: PageLine[] = [];
  for (const line of text.split('\n')) {
    const pageHeader = /^Page (\d+)$/.exec(line.trim());
    if (pageHeader) { page = Number(pageHeader[1]); continue; }
    if (line.trim()) lines.push({ page, text: line });
  }
  return lines;
}

function moneyValues(text: string): string[] {
  return [...text.matchAll(/\$\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/g)].map((match) => match[1]);
}

function parseFormDate(text: string): { term: NonNullable<DealTerms['closingDate']['value']>; raw: string } | null {
  // TREC prints a static "20" before a two-digit year widget. Text extraction
  // separates the static and typed portions ("20 26"), while some PDFs expose
  // a full four-digit year. Accept both representations.
  const match = /(?:on or before|changed to)\s+([A-Za-z]+\s+\d{1,2})\s*,?\s*20\s+(\d{2}|\d{4})\b/i.exec(text);
  if (!match) return null;
  const year = match[2].length === 2 ? `20${match[2]}` : match[2];
  const raw = `${match[1]} ${year}`;
  const term = parseDateTermExpression(raw);
  return term?.kind === 'absolute' ? { term, raw } : null;
}

function isSelectedSection(text: string, section: number): boolean {
  return new RegExp(`\\b4\\s*\\(${section}\\)`).test(text);
}

function textCitation(document: SourceDocument, page: number, label: string, quote: string, value: string) {
  const pageData = document.pages.find((item) => item.n === page);
  const normalized = value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  const block = pageData ? findBestMatchingBlock(pageData.blocks, normalized) : undefined;
  const source: SourceRef = {
    documentId: document.id, page, method: 'page_text', label,
    ...(block ? { bbox: block.bbox } : {}),
  };
  return { clause: `Page ${page}`, quote, verified: false, source };
}

function findBestMatchingBlock<T extends { text: string }>(blocks: T[], normalizedValue: string): T | undefined {
  const normalize = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  const exact = blocks.find((item) => normalize(item.text).includes(normalizedValue));
  if (exact) return exact;
  const tokens = normalizedValue.split(' ').filter((token) => token.length >= 3 || /^\d{2,}$/.test(token));
  let best: T | undefined;
  let bestScore = 0;
  for (const block of blocks) {
    const text = normalize(block.text);
    const score = tokens.filter((token) => text.includes(token)).length;
    if (score > bestScore) { best = block; bestScore = score; }
  }
  return best;
}

function cited<T>(value: T, citation: ReturnType<typeof textCitation>): Cited<T> {
  return { value, raw: citation.quote, status: 'specified', confidence: 'high', citations: [citation] };
}
