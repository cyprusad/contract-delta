import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const metadataSchema = z.object({ title: z.string(), description: z.string() });

export async function GET(): Promise<NextResponse> {
  const scenariosDirectory = path.join(process.cwd(), 'fixtures', 'scenarios');
  try {
    const entries = await readdir(scenariosDirectory, { withFileTypes: true });
    const scenarios = await Promise.all(entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => {
        const metadataPath = path.join(scenariosDirectory, entry.name, 'meta.json');
        try {
          const raw: unknown = JSON.parse(await readFile(metadataPath, 'utf8'));
          const parsed = metadataSchema.safeParse(raw);
          if (!parsed.success) return null;
          return { id: entry.name, ...parsed.data };
        } catch {
          return null;
        }
      }));
    return NextResponse.json({ scenarios: scenarios.filter((scenario) => scenario !== null).sort((a, b) => a.id.localeCompare(b.id)) });
  } catch {
    return NextResponse.json({ error: 'Scenario fixtures are unavailable.' }, { status: 500 });
  }
}
