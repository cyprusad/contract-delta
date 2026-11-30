import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  outputFileTracingIncludes: {
    '/api/analyze': ['./fixtures/scenarios/**/*', './fixtures/results/**/*'],
    '/api/scenarios': ['./fixtures/scenarios/**/*'],
  },
};

export default nextConfig;
