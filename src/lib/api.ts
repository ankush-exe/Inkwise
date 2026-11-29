import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import type { LookupAddress, LookupOptions } from 'node:dns';
import { setTimeout as delay } from 'node:timers/promises';
import type { ZodTypeAny, infer as Infer } from 'zod';
import { createWebhookSignature, isPublicWebhookAddress } from './network-security.mjs';
import { checkSharedRateLimit, sharedRateLimitRequired } from './shared-rate-limit.mjs';

type ApiKey = { id: string; key: string; scopes: string[] };
const VALID_SCOPES = new Set(['generate', 'improve', 'reply', 'summarize', 'webhooks:test', '*']);
type RateBucket = { count: number; reset: number };
const buckets = new Map<string, RateBucket>();
const MAX_BUCKETS = 5000;
const REQUEST_LIMIT = 30;
const REQUEST_WINDOW_MS = 60_000;

export function jsonError(message: string, status: number, code = 'REQUEST_ERROR') {
  return NextResponse.json({ error: { code, message } }, { status });
}

function configuredKeys(): ApiKey[] | null {
  try {
    const value: unknown = JSON.parse(process.env.CIA_API_KEYS || '[]');
    if (!Array.isArray(value) || value.length > 100) return null;
    const ids = new Set<string>();
    const keys = new Set<string>();
    for (const entry of value) {
      if (!entry || typeof entry.id !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/.test(entry.id) ||
          typeof entry.key !== 'string' || entry.key.length < 16 || entry.key.length > 256 ||
          !Array.isArray(entry.scopes) || entry.scopes.length === 0 ||
          entry.scopes.some((scope: unknown) => typeof scope !== 'string' || !VALID_SCOPES.has(scope)) ||
          new Set(entry.scopes).size !== entry.scopes.length || ids.has(entry.id) || keys.has(entry.key)) return null;
      ids.add(entry.id);
      keys.add(entry.key);
    }
    return value as ApiKey[];
  } catch {
    return null;
  }
}

function allowedKey(req: NextRequest, scope: string) {
  const header = req.headers.get('x-api-key');
  if (!header) return { status: 401 as const };
  const keys = configuredKeys();
  if (!keys) return { status: 500 as const };
  const presented = Buffer.from(header);
  let matched: ApiKey | undefined;
  // Compare each configured key instead of returning at the first match.
  for (const candidate of keys) {
    const expected = Buffer.from(candidate.key);
    const size = Math.max(presented.length, expected.length);
    const providedPadded = Buffer.alloc(size);
    const expectedPadded = Buffer.alloc(size);
    presented.copy(providedPadded);
    expected.copy(expectedPadded);
    const same = timingSafeEqual(providedPadded, expectedPadded) && presented.length === expected.length;
    if (same) matched = candidate;
  }
  if (!matched) return { status: 401 as const };
  if (!matched.scopes.includes(scope) && !matched.scopes.includes('*')) return { status: 403 as const };
  return { status: 200 as const, id: matched.id };
}

function clientAddress(req: NextRequest) {
  // x-real-ip must be overwritten by the hosting proxy. Ignore arbitrary X-Forwarded-For values.
  const candidate = req.headers.get('x-real-ip')?.trim();
  return candidate && isIP(candidate) ? candidate : 'unknown';
}

function allowRequest(address: string, limit: number, now = Date.now()) {
  const existing = buckets.get(address);
  if (existing && existing.reset > now) {
    if (existing.count >= limit) return false;
    existing.count++;
    return true;
  }
  if (existing) buckets.delete(address);
  if (buckets.size >= MAX_BUCKETS) {
    for (const [key, bucket] of buckets) if (bucket.reset <= now) buckets.delete(key);
  }
  if (buckets.size >= MAX_BUCKETS) {
    if (!buckets.has('__overflow__')) {
      const oldest = buckets.keys().next().value as string | undefined;
      if (oldest) buckets.delete(oldest);
    }
    const overflow = buckets.get('__overflow__');
    if (overflow && overflow.reset > now) {
      if (overflow.count >= limit) return false;
      overflow.count++;
    } else buckets.set('__overflow__', { count: 1, reset: now + REQUEST_WINDOW_MS });
    return true;
  }
  buckets.set(address, { count: 1, reset: now + REQUEST_WINDOW_MS });
  return true;
}

export async function handle<S extends ZodTypeAny>(
  req: NextRequest,
  schema: S,
  operation: (input: Infer<S>) => Promise<unknown>,
  opts: { external?: boolean; scope?: string; event?: string } = {},
) {
  if (opts.external) {
    const auth = allowedKey(req, opts.scope || '');
    if (auth.status !== 200) {
      const status = auth.status;
      return jsonError(
        status === 401 ? 'Missing or invalid API key.' : status === 403 ? 'API key lacks required scope.' : 'API key configuration is invalid.',
        status,
        status === 403 ? 'INSUFFICIENT_SCOPE' : status === 401 ? 'UNAUTHORIZED' : 'API_KEY_CONFIGURATION_INVALID',
      );
    }
  }
  const address = clientAddress(req);
  const limit = opts.external ? REQUEST_LIMIT : 10;
  const category = opts.external ? 'external' : 'browser';
  let sharedResult: Awaited<ReturnType<typeof checkSharedRateLimit>>;
  try {
    sharedResult = await checkSharedRateLimit(address, {
      limit,
      window: '1 m',
      prefix: `correspond:rate-limit:v1:${category}`,
      required: sharedRateLimitRequired(),
    });
  } catch {
    return jsonError('Shared rate limiting is unavailable. Retry later.', 503, 'RATE_LIMITER_UNAVAILABLE');
  }
  const withinLimit = sharedResult
    ? sharedResult.allowed
    : allowRequest(`${address}:${category}`, limit);
  if (!withinLimit) {
    const reset = sharedResult?.reset ?? Date.now() + REQUEST_WINDOW_MS;
    const response = jsonError('Rate limit exceeded. Try again shortly.', 429, 'RATE_LIMITED');
    response.headers.set('retry-after', String(Math.max(1, Math.ceil((reset - Date.now()) / 1000))));
    return response;
  }
  if (!req.headers.get('content-type')?.toLowerCase().includes('application/json')) return jsonError('Content-Type must be application/json.', 415, 'UNSUPPORTED_MEDIA_TYPE');

  let raw: unknown;
  try {
    const reader = req.body?.getReader();
    if (!reader) return jsonError('Request body is required.', 400, 'INVALID_JSON');
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 32_768) {
        await reader.cancel();
        return jsonError('Request body exceeds 32 KB.', 413, 'PAYLOAD_TOO_LARGE');
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return jsonError('Request body must be valid JSON.', 400, 'INVALID_JSON');
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: { code: 'VALIDATION_ERROR', message: 'Request validation failed.', details: parsed.error.flatten() } }, { status: 400 });
  }
  try {
    const data = await operation(parsed.data);
    if (opts.external && opts.event) {
      const delivery = await deliver(opts.event, data);
      if (opts.event === 'webhook.test' && !delivery.ok) {
        return jsonError(`Webhook delivery failed: ${delivery.reason || 'destination unavailable'}.`, 502, 'WEBHOOK_DELIVERY_FAILED');
      }
      if (!delivery.ok) console.warn('Correspond webhook delivery failed', { event: opts.event, reason: delivery.reason });
      return NextResponse.json({ data, webhook: { delivered: delivery.ok } });
    }
    return NextResponse.json({ data });
  } catch (error) {
    const notConfigured = error instanceof Error && error.message.includes('GEMINI_API_KEY');
    return jsonError(notConfigured ? 'AI is not configured. Add GEMINI_API_KEY on the server.' : 'The AI provider could not complete this request. Please try again.', notConfigured ? 503 : 502, notConfigured ? 'AI_NOT_CONFIGURED' : 'AI_PROVIDER_ERROR');
  }
}

async function lookupWebhookHost(hostname: string) {
  const literalFamily = isIP(hostname);
  if (literalFamily) return isPublicWebhookAddress(hostname) ? { address: hostname, family: literalFamily } : null;
  const addresses = await lookup(hostname, { all: true, verbatim: true }).catch(() => []);
  if (!addresses.length || addresses.some(({ address }) => !isPublicWebhookAddress(address))) return null;
  return addresses[0];
}

function postWebhook(url: URL, payload: string, signature: string, pinnedAddress?: { address: string; family: number }) {
  const transport = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise<number>((resolve, reject) => {
    const request = transport(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-length': Buffer.byteLength(payload),
        'x-correspond-signature': signature,
      },
      ...(pinnedAddress ? {
        lookup: (hostname: string, _options: LookupOptions, callback: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) => {
          if (hostname.toLowerCase() !== url.hostname.toLowerCase()) return callback(Object.assign(new Error('Unexpected webhook hostname'), { code: 'EHOSTUNREACH' }), '', 4);
          callback(null, pinnedAddress.address, pinnedAddress.family);
        },
      } : {}),
    }, (response) => {
      clearTimeout(timer);
      response.resume();
      resolve(response.statusCode || 0);
    });
    const timer = setTimeout(() => request.destroy(new Error('Webhook request timed out')), 2500);
    request.once('error', (error) => { clearTimeout(timer); reject(error); });
    request.end(payload);
  });
}

async function deliver(event: string, data: unknown): Promise<{ ok: boolean; reason?: string }> {
  const url = process.env.WEBHOOK_URL;
  const secret = process.env.WEBHOOK_SECRET;
  if (!url || !secret) return { ok: false, reason: 'WEBHOOK_URL and WEBHOOK_SECRET are not configured' };

  let parsed: URL;
  try { parsed = new URL(url); } catch { return { ok: false, reason: 'WEBHOOK_URL is invalid' }; }
  if (parsed.username || parsed.password) return { ok: false, reason: 'destination URL must not contain credentials' };
  const localDevelopment = parsed.hostname === 'localhost' && process.env.NODE_ENV !== 'production';
  if (localDevelopment) {
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false, reason: 'destination protocol is not supported' };
  } else {
    if (parsed.protocol !== 'https:') return { ok: false, reason: 'destination must use HTTPS' };
    const resolved = await lookupWebhookHost(parsed.hostname);
    if (!resolved) return { ok: false, reason: 'destination is not a public network address' };
    return deliverWithRetry(event, data, parsed, secret, resolved);
  }
  return deliverWithRetry(event, data, parsed, secret);
}

async function deliverWithRetry(event: string, data: unknown, url: URL, secret: string, pinnedAddress?: { address: string; family: number }) {
  const payload = JSON.stringify({ id: randomUUID(), timestamp: new Date().toISOString(), event, data });
  const signature = createWebhookSignature(payload, secret);
  let reason = 'delivery request failed';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const status = await postWebhook(url, payload, signature, pinnedAddress);
      if (status >= 200 && status < 300) return { ok: true };
      reason = `destination returned HTTP ${status}`;
      if (status < 500 && status !== 429) break;
    } catch (error) {
      reason = error instanceof Error && error.message.includes('timed out') ? 'destination timed out' : 'delivery request failed';
    }
    if (attempt === 0) await delay(100);
  }
  return { ok: false, reason };
}
