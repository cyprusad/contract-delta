import { parseDateTermExpression } from '../dates';
import { parseMoneyToCents } from '../money';
import type { Cited, DealTerms } from '../types';
import type { PdfField, Reading, SourceDocument, SourceRef } from './types';

const CONTRACT_FIELD_NAMES = {
  cashPortion: 'undefined_3',
  financedPortion: 'undefined_4',
  salesPrice: 'undefined_5',
  closingDate: 'A The closing of the sale will be on or before',
  closingYear: '20',
  titleSeller: 'Sellers_2',
  titleBuyer: 'Buyers expense no later',
  hoaYes: '1Within',
  hoaNo: '2 Within',
} as const;

/** Map only fields with label/position verification in the P2.1 inventory. */
export function mapAcroForm(document: SourceDocument): Reading {
  const terms: Partial<DealTerms> = {};
  const sources: Reading['sources'] = {};
  const warnings: string[] = [...document.warnings];
  if (document.formId !== '20-19') {
    return { terms, sources, warnings: [...warnings, `No verified AcroForm mapping is available for TREC ${document.formId}.`] };
  }

  const byName = new Map(document.fields.map((field) => [field.name, field]));
  for (const [term, fieldName] of [
    ['cashPortionCents', CONTRACT_FIELD_NAMES.cashPortion],
    ['financedPortionCents', CONTRACT_FIELD_NAMES.financedPortion],
    ['salesPriceCents', CONTRACT_FIELD_NAMES.salesPrice],
  ] as const) {
    const field = usableText(byName.get(fieldName));
    const cents = field ? parseMoneyToCents(String(field.value)) : null;
    if (field && cents !== null) {
      const cite = citation(document, field, String(field.value));
      terms[term] = cited(cents, cite);
      sources[term] = [cite.source!];
    }
  }

  const dateField = usableText(byName.get(CONTRACT_FIELD_NAMES.closingDate));
  const yearField = usableText(byName.get(CONTRACT_FIELD_NAMES.closingYear));
  if (dateField && yearField && dateField.value && /^\d{4}$/.test(String(yearField.value).trim())) {
    const dateText = `${String(dateField.value).trim()} ${String(yearField.value).trim()}`;
    const dateTerm = parseDateTermExpression(dateText);
    if (dateTerm) {
      const cite = citation(document, dateField, dateText);
      cite.source!.label = 'Closing date';
      terms.closingDate = cited(dateTerm, cite);
      sources.closingDate = [cite.source!, citation(document, yearField, String(yearField.value)).source!];
    } else {
      warnings.push('The filled closing date fields could not be parsed as a complete date.');
    }
  }

  const titleSeller = byName.get(CONTRACT_FIELD_NAMES.titleSeller);
  const titleBuyer = byName.get(CONTRACT_FIELD_NAMES.titleBuyer);
  if (isChecked(titleSeller) && isChecked(titleBuyer)) {
    warnings.push('Both title-policy payer choices are checked; left the payer unclear.');
  } else if (isChecked(titleSeller) || isChecked(titleBuyer)) {
    const field = (isChecked(titleSeller) ? titleSeller : titleBuyer)!;
    const value = isChecked(titleSeller) ? 'seller' : 'buyer';
    const cite = citation(document, field, value);
    terms.titlePolicyPaidBy = cited(value, cite);
    sources.titlePolicyPaidBy = [cite.source!];
  }

  const hoaYes = byName.get(CONTRACT_FIELD_NAMES.hoaYes);
  const hoaNo = byName.get(CONTRACT_FIELD_NAMES.hoaNo);
  if (isChecked(hoaYes) && isChecked(hoaNo)) {
    warnings.push('Both HOA membership choices are checked; left HOA status unclear.');
  } else if (isChecked(hoaYes) || isChecked(hoaNo)) {
    const field = (isChecked(hoaYes) ? hoaYes : hoaNo)!;
    const value = isChecked(hoaYes);
    const cite = citation(document, field, value ? 'Yes' : 'No');
    terms.hasHoa = cited(value, cite);
    sources.hasHoa = [cite.source!];
  }
  return { terms, sources, warnings };
}

function usableText(field?: PdfField): field is PdfField & { type: 'text'; value: string } {
  return field?.type === 'text' && typeof field.value === 'string';
}

function isChecked(field?: PdfField): boolean {
  return field?.type === 'checkbox' && field.value === true;
}

function citation(document: SourceDocument, field: PdfField, quote: string) {
  const source: SourceRef = {
    documentId: document.id, page: field.bbox.page, method: 'acroform', fieldName: field.name,
    label: field.name, bbox: field.bbox,
  };
  return { clause: field.name, quote, verified: false, source };
}

function cited<T>(value: T, citation: ReturnType<typeof citation>): Cited<T> {
  return { value, raw: citation.quote, status: 'specified', confidence: 'high', citations: [citation] };
}
