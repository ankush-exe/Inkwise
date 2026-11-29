export type SharedRateLimitOptions = {
  env?: Record<string, string | undefined>;
  url?: string;
  token?: string;
  required?: boolean;
  limit?: number;
  window?: string;
  prefix?: string;
  limiterFactory?: (settings: { url: string; token: string; limit: number; window: string; prefix: string }) => Promise<{ limit: (identifier: string) => Promise<{ success: boolean; reset: number; reason?: string }> }> | { limit: (identifier: string) => Promise<{ success: boolean; reset: number; reason?: string }> };
};
export type SharedRateLimitResult = { allowed: boolean; reset: number } | null;
export class RateLimitConfigurationError extends Error { code: 'RATE_LIMIT_CONFIGURATION' }
export class RateLimitBackendError extends Error { code: 'RATE_LIMIT_BACKEND' }
export function sharedRateLimitRequired(env?: Record<string, string | undefined>): boolean;
export function checkSharedRateLimit(identifier: string, options?: SharedRateLimitOptions): Promise<SharedRateLimitResult>;
