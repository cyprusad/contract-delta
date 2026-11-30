import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';

const scenarioIdSchema = z.string().regex(/^[a-z0-9-]+$/);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ scenarioId: string }> },
): Promise<NextResponse> {
  const { scenarioId } = await context.params;
  if (!scenarioIdSchema.safeParse(scenarioId).success) {
    return NextResponse.json({ error: 'Scenario not found.' }, { status: 404 });
  }

  const directory = path.join(process.cwd(), 'fixtures', 'scenarios', scenarioId);
  try {
    const contract = await readFile(path.join(directory, '01-contract.txt'), 'utf8');
    const amendments = await Promise.all([1, 2].map(async (index) => {
      try { return await readFile(path.join(directory, `0${index + 1}-amendment-${index}.txt`), 'utf8'); }
      catch { return null; }
    }));
    return NextResponse.json({ contract, amendments: amendments.filter((item): item is string => item !== null) });
  } catch {
    return NextResponse.json({ error: 'Scenario documents are unavailable.' }, { status: 404 });
  }
}
