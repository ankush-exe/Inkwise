import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkSharedRateLimit,
  RateLimitBackendError,
  RateLimitConfigurationError,
} from '../src/lib/shared-rate-limit.mjs';

const credentials = {
  env: { NODE_ENV: 'development' },
  url: 'https://unit.test.upstash.io',
  token: 'unit-test-token',
};

test('shared limiter is optional in local development and required in production', async () => {
  assert.equal(await checkSharedRateLimit('client', { env: { NODE_ENV: 'development' } }), null);
  await assert.rejects(
    checkSharedRateLimit('client', { env: { NODE_ENV: 'production' } }),
    RateLimitConfigurationError,
  );
  await assert.rejects(
    checkSharedRateLimit('client', { env: { NODE_ENV: 'development' }, url: credentials.url, required: true }),
    RateLimitConfigurationError,
  );
});

test('shared limiter returns allow and deny decisions from backend', async () => {
  const settingsSeen = [];
  let allowed = true;
  const limiterFactory = (settings) => {
    settingsSeen.push(settings);
    return { limit: async () => ({ success: allowed, reset: 1234 }) };
  };
  assert.deepEqual(await checkSharedRateLimit('client', { ...credentials, limiterFactory }), { allowed: true, reset: 1234 });
  allowed = false;
  assert.deepEqual(await checkSharedRateLimit('client', { ...credentials, limiterFactory }), { allowed: false, reset: 1234 });
  assert.equal(settingsSeen[0].limit, 10);
  assert.equal(settingsSeen[0].prefix, 'correspond:rate-limit:v1:browser');
});

test('shared limiter fails closed when backend fails or times out', async () => {
  await assert.rejects(checkSharedRateLimit('client', {
    ...credentials,
    limiterFactory: () => ({ limit: async () => { throw new Error('backend unavailable'); } }),
  }), RateLimitBackendError);
  await assert.rejects(checkSharedRateLimit('client', {
    ...credentials,
    limiterFactory: () => ({ limit: async () => ({ success: true, reset: 1234, reason: 'timeout' }) }),
  }), RateLimitBackendError);
});
