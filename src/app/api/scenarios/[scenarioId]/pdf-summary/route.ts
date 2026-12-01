import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { mapAcroForm } from '@/lib/documents/mapAcroForm';
import { mapPageText } from '@/lib/documents/mapPageText';
import { reconcileReadings } from '@/lib/documents/reconcile';
import { readPdf } from '@/lib/documents/readPdf';

const SAFE_ID = /^[a-z0-9-]+$/;

/** Return compact local PDF extraction coverage for the allowlisted synthetic corpus. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ scenarioId: string }> },
): Promise<NextResponse> {
  const { scenarioId } = await context.params;
  if (!SAFE_ID.test(scenarioId)) return NextResponse.json({ error: 'Scenario not found.' }, { status: 404 });
  try {
    const corpusRoot = path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus');
    const index = JSON.parse(await readFile(path.join(corpusRoot, 'index.json'), 'utf8')) as {
      cases: Array<{ id: string; documents: Array<{ id: string; file: string }> }>;
    };
    const scenario = index.cases.find((item) => item.id === scenarioId);
    if (!scenario) return NextResponse.json({ documents: [] });
    const documents = await Promise.all(scenario.documents.map(async (entry) => {
      if (path.basename(entry.file) !== entry.file) throw new Error('Invalid corpus filename.');
      const filename = path.join(corpusRoot, scenarioId, entry.file);
      const source = await readPdf(new Uint8Array(await readFile(filename)), entry.file);
      const formReading = mapAcroForm(source);
      const textReading = mapPageText(source);
      const reading = reconcileReadings(formReading, textReading);
      const mappedFields = new Set(Object.values(formReading.sources).flat().map((ref) => ref.fieldName).filter(Boolean));
      const populated = source.fields.filter((field) => field.value === true || typeof field.value === 'string' && field.value.trim().length > 0);
      const unmappedPopulated = populated.filter((field) => !mappedFields.has(field.name));
      const supportedTerms = source.formId === '20-19'
        ? ['cashPortionCents', 'financedPortionCents', 'salesPriceCents', 'earnestMoneyCents', 'optionFeeCents', 'optionPeriod', 'closingDate', 'sellerConcessionsCents', 'titlePolicyPaidBy', 'hasHoa']
        : source.formId === '39-11'
          ? ['salesPriceCents', 'closingDate', 'sellerConcessionsCents', 'optionPeriod']
          : [];
      const coveredTerms = new Set([...Object.keys(formReading.terms), ...Object.keys(textReading.terms)]);
      return {
        id: entry.id,
        formId: source.formId,
        formVersion: source.formVersion,
        pageCount: source.pageCount,
        fieldCount: source.fields.length,
        pagesWithText: source.pages.filter((page) => page.status === 'parsed').length,
        pagesNeedingReview: source.pages.filter((page) => page.status === 'needs_ocr').map((page) => page.n),
        supportedTerms,
        notSpecifiedTerms: supportedTerms.filter((fieldPath) => !coveredTerms.has(fieldPath)),
        mappedTerms: Object.keys(reading.terms),
        formTerms: formReading.terms,
        textTerms: textReading.terms,
        disagreements: reading.coverage.disagreements,
        populatedFieldCount: populated.length,
        unmappedPopulatedCount: unmappedPopulated.length,
        unmappedPopulatedFields: unmappedPopulated.slice(0, 12).map((field) => ({
          name: field.name,
          value: typeof field.value === 'string' ? field.value.slice(0, 140) : field.value,
          page: field.bbox.page,
        })),
        warnings: [...formReading.warnings, ...textReading.warnings, ...reading.warnings],
      };
    }));
    return NextResponse.json({ documents }, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch {
    return NextResponse.json({ error: 'PDF extraction summary is unavailable.' }, { status: 500 });
  }
}
