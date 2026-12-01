import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { mapAcroForm, mappedAcroFormFieldNames } from '@/lib/documents/mapAcroForm';
import { mapPageText } from '@/lib/documents/mapPageText';
import { reconcileReadings } from '@/lib/documents/reconcile';
import { readPdf } from '@/lib/documents/readPdf';
import { refineAcroFormValueBoxes } from '@/lib/documents/extractReading';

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
      cases: Array<{ id: string; documents: Array<{ id: string; file: string; acroformFile?: string }> }>;
    };
    const scenario = index.cases.find((item) => item.id === scenarioId);
    if (!scenario) return NextResponse.json({ documents: [] });
    const documents = await Promise.all(scenario.documents.map(async (entry) => {
      if (path.basename(entry.file) !== entry.file) throw new Error('Invalid corpus filename.');
      const directory = path.join(corpusRoot, scenarioId);
      const textSource = await readPdf(new Uint8Array(await readFile(path.join(directory, entry.file))), entry.file);
      textSource.id = entry.id;
      const formFile = entry.acroformFile ?? entry.file;
      const formSource = await readPdf(new Uint8Array(await readFile(path.join(directory, formFile))), formFile);
      formSource.id = entry.id;
      const formReading = refineAcroFormValueBoxes(mapAcroForm(formSource), textSource);
      const textReading = mapPageText(textSource);
      const reading = reconcileReadings(formReading, textReading);
      const mappedFields = new Set(mappedAcroFormFieldNames(formSource));
      const populated = formSource.fields.filter((field) => field.value === true || typeof field.value === 'string' && field.value.trim().length > 0);
      const unmappedPopulated = populated.filter((field) => !mappedFields.has(field.name));
      const notAnalyzedFields = formSource.fields.filter((field) => !mappedFields.has(field.name)).map((field) => ({
        name: field.name,
        page: field.bbox.page,
        populated: field.value === true || typeof field.value === 'string' && field.value.trim().length > 0,
        value: typeof field.value === 'string' ? field.value.slice(0, 140) : field.value,
      }));
      const supportedTerms = formSource.formId === '20-19'
        ? ['cashPortionCents', 'financedPortionCents', 'salesPriceCents', 'earnestMoneyCents', 'optionFeeCents', 'optionPeriod', 'closingDate', 'sellerConcessionsCents', 'titlePolicyPaidBy', 'hasHoa']
        : formSource.formId === '39-11'
          ? ['salesPriceCents', 'closingDate', 'sellerConcessionsCents', 'optionPeriod']
          : [];
      const coveredTerms = new Set([...Object.keys(formReading.terms), ...Object.keys(textReading.terms)]);
      return {
        id: entry.id,
        formId: formSource.formId,
        formVersion: formSource.formVersion,
        pageCount: textSource.pageCount,
        pages: textSource.pages.map((page) => ({
          n: page.n,
          width: page.width,
          height: page.height,
          status: page.status,
          imageUrl: `/trec-pages/${scenarioId}/${entry.id === 'amendment-1' ? 'amendment' : entry.id}-p${String(page.n).padStart(2, '0')}.png`,
        })),
        fieldCount: formSource.fields.length,
        mappedFieldCount: mappedFields.size,
        pagesWithText: textSource.pages.filter((page) => page.status === 'parsed').length,
        pagesNeedingReview: textSource.pages.filter((page) => page.status === 'needs_ocr').map((page) => page.n),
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
        notAnalyzedFields,
        warnings: [...formReading.warnings, ...textReading.warnings, ...reading.warnings],
      };
    }));
    return NextResponse.json({ documents }, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch (error) {
    console.error(`[pdf-summary] failed for ${scenarioId}:`, error);
    return NextResponse.json({ error: 'PDF extraction summary is unavailable.' }, { status: 500 });
  }
}
