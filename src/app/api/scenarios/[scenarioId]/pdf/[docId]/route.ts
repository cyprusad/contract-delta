import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';

const SAFE_ID = /^[a-z0-9-]+$/;

/** Serve only generated, synthetic corpus PDFs. No arbitrary filesystem path is accepted. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ scenarioId: string; docId: string }> },
): Promise<Response> {
  const { scenarioId, docId } = await context.params;
  if (!SAFE_ID.test(scenarioId) || !(docId === 'contract' || /^amendment-\d+$/.test(docId))) {
    return NextResponse.json({ error: 'PDF not found.' }, { status: 404 });
  }
  try {
    const indexPath = path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus/index.json');
    const index = JSON.parse(await readFile(indexPath, 'utf8')) as {
      cases: Array<{ id: string; documents: Array<{ id: string; file: string }> }>;
    };
    const scenario = index.cases.find((item) => item.id === scenarioId);
    const document = scenario?.documents.find((item) => item.id === docId);
    if (!document || path.basename(document.file) !== document.file) {
      return NextResponse.json({ error: 'PDF not found.' }, { status: 404 });
    }
    const bytes = await readFile(path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus', scenarioId, document.file));
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${scenarioId}-${docId}.pdf"`,
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'PDF not found.' }, { status: 404 });
  }
}
