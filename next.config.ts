import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/api/analyze': ['./fixtures/scenarios/**/*', './fixtures/results/**/*'],
    '/api/scenarios': ['./fixtures/scenarios/**/*'],
  },
};

export default nextConfig;
