import type { NextConfig } from 'next';

const pdfRuntimeIncludes = [
  './docs/reference/trec/synthetic/corpus/**/*',
  './node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs',
  './node_modules/pdfjs-dist/standard_fonts/**/*',
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  outputFileTracingIncludes: {
    '/api/analyze': [
      './fixtures/scenarios/**/*',
      './fixtures/results/**/*',
      ...pdfRuntimeIncludes,
    ],
    '/api/scenarios': ['./fixtures/scenarios/**/*'],
    '/api/scenarios/[scenarioId]': pdfRuntimeIncludes,
    '/api/scenarios/[scenarioId]/pdf-summary': pdfRuntimeIncludes,
    '/api/scenarios/[scenarioId]/pdf/[docId]': ['./docs/reference/trec/synthetic/corpus/**/*'],
    '/api/scenarios/[scenarioId]/pdf/[docId]/page/[pageNo]': pdfRuntimeIncludes,
  },
};

export default nextConfig;
