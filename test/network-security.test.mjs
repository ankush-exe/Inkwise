import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebhookSignature, isPublicWebhookAddress, verifyWebhookSignature } from '../src/lib/network-security.mjs';
import { filterHistory, readDraft, readHistory } from '../src/lib/history.mjs';

test('webhook address check blocks private and special-use IPv4 and IPv6 ranges', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '100.64.0.1', '169.254.2.3', '172.31.2.3', '192.168.1.5', '192.31.196.1', '192.52.193.1', '192.88.99.1', '192.175.48.1', '198.18.0.1', '203.0.113.4', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:192.168.1.1', '2001:db8::1', '2002:0808::1']) {
    assert.equal(isPublicWebhookAddress(address), false, address);
  }
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
    assert.equal(isPublicWebhookAddress(address), true, address);
  }
});

test('webhook signatures cover the exact body and reject modifications', () => {
  const body = '{"id":"evt-1","event":"webhook.test"}';
  const signature = createWebhookSignature(body, 'test-secret');
  assert.match(signature, /^sha256=[\da-f]{64}$/);
  assert.equal(verifyWebhookSignature(body, signature, 'test-secret'), true);
  assert.equal(verifyWebhookSignature(`${body} `, signature, 'test-secret'), false);
  assert.equal(verifyWebhookSignature(body, 'sha256=bad', 'test-secret'), false);
});

test('history loading rejects malformed records, bounds storage, and searches subjects safely', () => {
  const entry = { id: 'draft-1', title: 'Extension', tool: 'Email draft', date: '2026-11-28T10:00:00.000Z', subject: 'Request a two-day extension', body: 'Dear professor' };
  const history = readHistory([entry, { body: '<img src=x onerror=alert(1)>' }, ...Array.from({ length: 205 }, (_, i) => ({ ...entry, id: `draft-${i + 2}`, subject: `Subject ${i}` }))]);
  assert.equal(history.length, 200);
  assert.equal(filterHistory(history, 'two-day').length, 1);
  assert.equal(filterHistory(history, '  ').length, 200);
  assert.equal(readHistory({ malicious: true }).length, 0);
  assert.equal(readHistory([{ ...entry, date: 'not-a-date' }]).length, 0);
});

test('history loads newest drafts first even when stored records are out of order', () => {
  const draft = (id, date) => ({ id, title: id, tool: 'Compose', date, subject: id, body: '' });
  const history = readHistory([
    draft('older', '2026-01-01T00:00:00.000Z'),
    draft('newer', '2026-03-01T00:00:00.000Z'),
    draft('middle', '2026-02-01T00:00:00.000Z'),
  ]);
  assert.deepEqual(history.map(({ id }) => id), ['newer', 'middle', 'older']);
});

test('draft recovery accepts the current version and rejects malformed or oversized saved values', () => {
  const draft = { version: 1, tool: 'Compose', recipient: 'Professor', purpose: 'Extension', context: '', tone: 'Professional', length: 'Medium', instructions: '', input: '', desired: '', subject: '', body: '' };
  assert.equal(readDraft(draft).purpose, 'Extension');
  assert.equal(readDraft({ ...draft, tool: 'javascript:alert(1)' }), null);
  assert.equal(readDraft({ ...draft, version: 2 }), null);
  assert.equal(readDraft({ ...draft, body: 'x'.repeat(20_001) }), null);
  assert.equal(readDraft(null), null);
});
