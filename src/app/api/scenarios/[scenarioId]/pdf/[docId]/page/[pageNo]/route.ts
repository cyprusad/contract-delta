import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';

const SAFE_ID = /^[a-z0-9-]+$/;

/** Serve a pre-rendered page image from the allowlisted synthetic corpus. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ scenarioId: string; docId: string; pageNo: string }> },
): Promise<NextResponse> {
  const { scenarioId, docId, pageNo } = await context.params;
  const page = Number(pageNo);
  if (!SAFE_ID.test(scenarioId) || !SAFE_ID.test(docId) || !Number.isInteger(page) || page < 1 || page > 99) {
    return NextResponse.json({ error: 'Page not found.' }, { status: 404 });
  }

  try {
    const root = path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus');
    const index = JSON.parse(await readFile(path.join(root, 'index.json'), 'utf8')) as {
      cases: Array<{ id: string; documents: Array<{ id: string; pages: string[] }> }>;
    };
    const scenario = index.cases.find((item) => item.id === scenarioId);
    const document = scenario?.documents.find((item) => item.id === docId);
    if (!document) return NextResponse.json({ error: 'Page not found.' }, { status: 404 });

    const filename = `${docId === 'amendment-1' ? 'amendment' : docId}-p${String(page).padStart(2, '0')}.png`;
    if (!document.pages.includes(filename)) return NextResponse.json({ error: 'Page not found.' }, { status: 404 });
    const image = await readFile(path.join(root, scenarioId, filename));
    return new NextResponse(new Uint8Array(image), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=3600' },
    });
  } catch {
    return NextResponse.json({ error: 'Page image not found.' }, { status: 404 });
  }
}
