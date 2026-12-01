import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { loadPdfScenario } from '@/lib/documents/loadPdfScenario';

const scenarioIdSchema = z.string().regex(/^[a-z0-9-]+$/);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ scenarioId: string }> },
): Promise<NextResponse> {
  const { scenarioId } = await context.params;
  if (!scenarioIdSchema.safeParse(scenarioId).success) {
    return NextResponse.json({ error: 'Scenario not found.' }, { status: 404 });
  }

  if (request.nextUrl.searchParams.get('source') === 'pdf') {
    const pdfScenario = await loadPdfScenario(scenarioId);
    if (pdfScenario) {
      const pdfs = pdfScenario.documents.map((document, index) => ({
        id: index === 0 ? 'contract' : `amendment-${index}`,
        label: index === 0 ? 'Open synthetic contract PDF' : `Open synthetic amendment ${index} PDF`,
        url: `/api/scenarios/${encodeURIComponent(scenarioId)}/pdf/${index === 0 ? 'contract' : `amendment-${index}`}`,
      }));
      return NextResponse.json({ contract: pdfScenario.text[0] ?? '', amendments: pdfScenario.text.slice(1), pdfs });
    }
  }

  const directory = path.join(process.cwd(), 'fixtures', 'scenarios', scenarioId);
  try {
    const contract = await readFile(path.join(directory, '01-contract.txt'), 'utf8');
    const amendments = await Promise.all([1, 2].map(async (index) => {
      try { return await readFile(path.join(directory, `0${index + 1}-amendment-${index}.txt`), 'utf8'); }
      catch { return null; }
    }));
    let pdfs: Array<{ id: string; label: string; url: string }> = [];
    try {
      const indexPath = path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus/index.json');
      const index = JSON.parse(await readFile(indexPath, 'utf8')) as {
        cases: Array<{ id: string; documents: Array<{ id: string }> }>;
      };
      const corpusScenario = index.cases.find((item) => item.id === scenarioId);
      pdfs = corpusScenario?.documents.map((document) => ({
        id: document.id,
        label: document.id === 'contract' ? 'Open synthetic contract PDF' : 'Open synthetic amendment PDF',
        url: `/api/scenarios/${encodeURIComponent(scenarioId)}/pdf/${encodeURIComponent(document.id)}`,
      })) ?? [];
    } catch { /* Text-only fixtures remain usable without a PDF corpus entry. */ }
    return NextResponse.json({ contract, amendments: amendments.filter((item): item is string => item !== null), pdfs });
  } catch {
    return NextResponse.json({ error: 'Scenario documents are unavailable.' }, { status: 404 });
  }
}
