/* eslint-disable @typescript-eslint/no-require-imports -- Next's production route bundles are CommonJS. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns/promises');
const { isIP } = require('node:net');
const { verifyWebhookSignature } = require('../src/lib/network-security.mjs');

process.env.NODE_ENV = 'test';
process.env.UPSTASH_REDIS_REST_URL = 'https://unit.test.upstash.io';
process.env.UPSTASH_REDIS_REST_TOKEN = 'unit-test-token';
const rateCounts = new Map();
globalThis[Symbol.for('correspond-ai.rate-limit-test-factory')] = async ({ prefix, limit }) => ({
  limit: async (identifier) => {
    const key = `${prefix}:${identifier}`;
    const count = (rateCounts.get(key) || 0) + 1;
    rateCounts.set(key, count);
    return { success: count <= limit, reset: Date.now() + 60_000 };
  },
});
process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['generate', 'webhooks:test'] }]);
process.env.GEMINI_API_KEY = '';

const mockStatuses = [];
const mockRequests = [];
let mockResolvedAddresses = [{ address: '8.8.8.8', family: 4 }];
const mockRequest = (url, options, callback) => {
  const request = new EventEmitter();
  request.setTimeout = () => request;
  request.destroy = (error) => { queueMicrotask(() => request.emit('error', error)); return request; };
  request.end = (body) => {
    mockRequests.push({ url: String(url), options, body });
    const response = new EventEmitter();
    response.statusCode = mockStatuses.length ? mockStatuses.shift() : 204;
    response.resume = () => {};
    queueMicrotask(() => callback(response));
  };
  return request;
};
http.request = mockRequest;
https.request = mockRequest;
dns.lookup = async (hostname) => isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : mockResolvedAddresses;

const generate = require('../.next/server/app/api/v1/generate/route.js').routeModule.userland;
const improve = require('../.next/server/app/api/ai/improve/route.js').routeModule.userland;
const webhook = require('../.next/server/app/api/v1/webhooks/test/route.js').routeModule.userland;

async function post(route, path, body, { key = 'local-integration-test-key', ip = '192.0.2.40' } = {}) {
  const { NextRequest } = require('next/server');
  const request = new NextRequest(`http://localhost${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...(key ? { 'x-api-key': key } : {}) },
    body,
  });
  const response = await route.POST(request);
  return { status: response.status, body: await response.json() };
}

test('external API route enforces authentication, scope, JSON and schema validation', async () => {
  assert.equal((await post(generate, '/api/v1/generate', JSON.stringify({ recipient: 'Professor', purpose: 'Extension' }), { key: 'incorrect-key' })).status, 401);
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['summarize'] }]);
  const wrongScope = await post(generate, '/api/v1/generate', JSON.stringify({ recipient: 'Professor', purpose: 'Extension' }));
  assert.equal(wrongScope.status, 403);
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['generate'] }]);
  assert.equal((await post(generate, '/api/v1/generate', '{bad')).status, 400);
  const invalid = await post(generate, '/api/v1/generate', JSON.stringify({ recipient: '', purpose: 'Extension' }));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
  assert.equal((await post(generate, '/api/v1/generate', JSON.stringify({ recipient: 'x'.repeat(33_000), purpose: 'Extension' }))).status, 413);
});

test('API key configuration rejects ambiguous records and supports explicit wildcard access', async () => {
  const body = JSON.stringify({ recipient: 'Professor', purpose: 'Extension' });
  const ip = '198.51.100.91';
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['generate'] }]);
  assert.equal((await post(generate, '/api/v1/generate', body, { key: '', ip })).body.error.code, 'UNAUTHORIZED');

  for (const records of [
    [{ id: 'same', key: 'local-integration-test-key', scopes: ['generate'] }, { id: 'same', key: 'another-integration-test-key', scopes: ['reply'] }],
    [{ id: 'one', key: 'local-integration-test-key', scopes: ['generate'] }, { id: 'two', key: 'local-integration-test-key', scopes: ['reply'] }],
    [{ id: 'one', key: 'local-integration-test-key', scopes: ['admin'] }],
    [{ id: 'bad id', key: 'local-integration-test-key', scopes: ['generate'] }],
    [{ id: 'one', key: 'short', scopes: ['generate'] }],
  ]) {
    process.env.CIA_API_KEYS = JSON.stringify(records);
    const invalid = await post(generate, '/api/v1/generate', body, { ip: `${ip}-${records[0].id}` });
    assert.equal(invalid.status, 500);
    assert.equal(invalid.body.error.code, 'API_KEY_CONFIGURATION_INVALID');
  }

  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'wildcard-client', key: 'local-integration-test-key', scopes: ['*'] }]);
  const wildcard = await post(generate, '/api/v1/generate', body, { ip: '198.51.100.92' });
  assert.equal(wildcard.status, 503);
  assert.equal(wildcard.body.error.code, 'AI_NOT_CONFIGURED');
});

test('external endpoint reports missing Gemini credentials without exposing provider details', async () => {
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['generate'] }]);
  const result = await post(generate, '/api/v1/generate', JSON.stringify({ recipient: 'Professor', purpose: 'Extension' }));
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'AI_NOT_CONFIGURED');
});

test('webhook test posts a signed payload and reports delivery status', async () => {
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['webhooks:test'] }]);
  process.env.WEBHOOK_URL = 'https://hooks.example.test/webhook';
  process.env.WEBHOOK_SECRET = 'local-test-webhook-secret';
  mockRequests.length = 0;
  const result = await post(webhook, '/api/v1/webhooks/test', '{}');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.deepEqual(result.body.webhook, { delivered: true });
  assert.equal(mockRequests.length, 1);
  const received = mockRequests[0];
  assert.equal(typeof received.options.lookup, 'function');
  const pinned = await new Promise((resolve, reject) => received.options.lookup('hooks.example.test', {}, (error, address, family) => error ? reject(error) : resolve({ address, family })));
  assert.deepEqual(pinned, { address: '8.8.8.8', family: 4 });
  const signature = received.options.headers['x-correspond-signature'];
  assert.equal(verifyWebhookSignature(received.body, signature, process.env.WEBHOOK_SECRET), true);
  const payload = JSON.parse(received.body);
  assert.equal(payload.event, 'webhook.test');
  assert.equal(typeof payload.id, 'string');
  assert.equal(Number.isNaN(Date.parse(payload.timestamp)), false);
});

test('webhook retries a transient response once with the same event ID and signature', async () => {
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['webhooks:test'] }]);
  mockRequests.length = 0;
  mockStatuses.push(503, 202);
  const result = await post(webhook, '/api/v1/webhooks/test', '{}');
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(mockRequests.length, 2);
  assert.equal(mockRequests[0].body, mockRequests[1].body);
  assert.equal(mockRequests[0].options.headers['x-correspond-signature'], mockRequests[1].options.headers['x-correspond-signature']);
});

test('webhook failure is visible and private destinations are rejected before sending', async () => {
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['webhooks:test'] }]);
  process.env.WEBHOOK_URL = 'https://hooks.example.test/private';
  mockResolvedAddresses = [{ address: '10.1.2.3', family: 4 }];
  const count = mockRequests.length;
  const result = await post(webhook, '/api/v1/webhooks/test', '{}');
  assert.equal(result.status, 502);
  assert.equal(result.body.error.code, 'WEBHOOK_DELIVERY_FAILED');
  assert.equal(mockRequests.length, count);
  process.env.WEBHOOK_URL = 'https://127.0.0.1/private';
  mockResolvedAddresses = [{ address: '8.8.8.8', family: 4 }];
  const literalResult = await post(webhook, '/api/v1/webhooks/test', '{}');
  assert.equal(literalResult.status, 502);
  assert.equal(mockRequests.length, count);
});

test('webhook configuration failures return a clear 502 response', async () => {
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['webhooks:test'] }]);
  process.env.WEBHOOK_URL = '';
  process.env.WEBHOOK_SECRET = '';
  const result = await post(webhook, '/api/v1/webhooks/test', '{}');
  assert.equal(result.status, 502);
  assert.equal(result.body.error.code, 'WEBHOOK_DELIVERY_FAILED');
});

test('external and UI routes apply separate bounded per-address limits', async () => {
  process.env.CIA_API_KEYS = JSON.stringify([{ id: 'test-client', key: 'local-integration-test-key', scopes: ['generate'] }]);
  const externalIp = '198.51.100.88';
  for (let i = 0; i < 30; i++) {
    const result = await post(generate, '/api/v1/generate', JSON.stringify({ recipient: 'Professor', purpose: 'Extension' }), { ip: externalIp });
    assert.equal(result.status, 503);
  }
  assert.equal((await post(generate, '/api/v1/generate', JSON.stringify({ recipient: 'Professor', purpose: 'Extension' }), { ip: externalIp })).status, 429);

  const internalIp = '198.51.100.89';
  for (let i = 0; i < 10; i++) {
    const result = await post(improve, '/api/ai/improve', JSON.stringify({ text: 'Draft text' }), { key: '', ip: internalIp });
    assert.equal(result.status, 503);
  }
  assert.equal((await post(improve, '/api/ai/improve', JSON.stringify({ text: 'Draft text' }), { key: '', ip: internalIp })).status, 429);
});
