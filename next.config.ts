import type { NextConfig } from 'next';
const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['@upstash/redis', '@upstash/ratelimit'],
};
export default config;
