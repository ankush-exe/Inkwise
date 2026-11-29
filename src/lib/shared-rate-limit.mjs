const limiterCache = new Map();
const TEST_FACTORY = Symbol.for('correspond-ai.rate-limit-test-factory');

export class RateLimitConfigurationError extends Error {
  constructor() {
    super('Shared rate limiter credentials are required but missing or incomplete.');
    this.name = 'RateLimitConfigurationError';
    this.code = 'RATE_LIMIT_CONFIGURATION';
  }
}

export class RateLimitBackendError extends Error {
  constructor() {
    super('Shared rate limiter request failed.');
    this.name = 'RateLimitBackendError';
    this.code = 'RATE_LIMIT_BACKEND';
  }
}

export function sharedRateLimitRequired(env = process.env) {
  return env.NODE_ENV === 'production' || env.RATE_LIMIT_REQUIRE_SHARED === 'true';
}

async function createUpstashLimiter({ url, token, limit, window, prefix }) {
  const [{ Redis }, { Ratelimit }] = await Promise.all([
    import(/* webpackIgnore: true */ '@upstash/redis'),
    import(/* webpackIgnore: true */ '@upstash/ratelimit'),
  ]);
  const redis = new Redis({ url, token });
  return new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, window),
    prefix,
    analytics: false,
    ephemeralCache: false,
    // The SDK's timeout behavior is fail-open. Keep it beyond each route's Vercel
    // maxDuration so the platform terminates a stalled request with a 504 instead.
    timeout: 60_000,
  });
}

export async function checkSharedRateLimit(identifier, options = {}) {
  const env = options.env || process.env;
  const url = options.url ?? env.UPSTASH_REDIS_REST_URL;
  const token = options.token ?? env.UPSTASH_REDIS_REST_TOKEN;
  const required = options.required ?? sharedRateLimitRequired(env);
  const hasUrl = typeof url === 'string' && url.trim().length > 0;
  const hasToken = typeof token === 'string' && token.trim().length > 0;

  if (!hasUrl && !hasToken) {
    if (required) throw new RateLimitConfigurationError();
    return null;
  }
  if (!hasUrl || !hasToken) throw new RateLimitConfigurationError();

  const settings = {
    url: url.trim(),
    token: token.trim(),
    limit: options.limit ?? 10,
    window: options.window ?? '1 m',
    prefix: options.prefix ?? 'correspond:rate-limit:v1:browser',
  };
  try {
    const injectedFactory = options.limiterFactory ?? globalThis[TEST_FACTORY];
    let limiter;
    if (typeof injectedFactory === 'function') {
      limiter = await injectedFactory(settings);
    } else {
      const cacheKey = `${settings.url}\0${settings.token}\0${settings.limit}\0${settings.window}\0${settings.prefix}`;
      let pending = limiterCache.get(cacheKey);
      if (!pending) {
        pending = createUpstashLimiter(settings);
        limiterCache.set(cacheKey, pending);
        pending.catch(() => limiterCache.delete(cacheKey));
      }
      limiter = await pending;
    }

    const result = await limiter.limit(identifier);
    if (result.reason === 'timeout') throw new RateLimitBackendError();
    return { allowed: result.success, reset: result.reset };
  } catch {
    throw new RateLimitBackendError();
  }
}
