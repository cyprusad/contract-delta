import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const baseUrl = (process.env.CACHE_SOURCE_URL || 'http://localhost:3000').replace(/\/$/, '');
const outputDirectory = fileURLToPath(new URL('../public/cached-review/', import.meta.url));

const scenarioResponse = await fetch(`${baseUrl}/api/scenarios`);
if (!scenarioResponse.ok) throw new Error(`Scenario list request failed: HTTP ${scenarioResponse.status}`);
const { scenarios } = await scenarioResponse.json();
if (!Array.isArray(scenarios) || scenarios.length === 0) throw new Error('No scenarios were returned.');

await mkdir(outputDirectory, { recursive: true });
for (const { id } of scenarios) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`Unexpected scenario ID: ${id}`);
  const [analysisResponse, summaryResponse] = await Promise.all([
    fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId: id, mode: 'cached' }),
    }),
    fetch(`${baseUrl}/api/scenarios/${encodeURIComponent(id)}/pdf-summary`),
  ]);
  if (!analysisResponse.ok) throw new Error(`${id} analysis failed: HTTP ${analysisResponse.status}`);
  if (!summaryResponse.ok) throw new Error(`${id} PDF summary failed: HTTP ${summaryResponse.status}`);

  const [analysis, pdfSummary] = await Promise.all([analysisResponse.json(), summaryResponse.json()]);
  await Promise.all([
    writeFile(path.join(outputDirectory, `${id}.analysis.json`), `${JSON.stringify(analysis)}\n`),
    writeFile(path.join(outputDirectory, `${id}.pdf-summary.json`), `${JSON.stringify(pdfSummary)}\n`),
  ]);
  process.stdout.write(`Refreshed cached review for ${id}\n`);
}
