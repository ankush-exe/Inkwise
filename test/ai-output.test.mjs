import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAiOutput } from '../src/lib/ai-output.mjs';

test('AI output parser accepts clean and fenced JSON while returning only the contract fields', () => {
  assert.deepEqual(parseAiOutput('{"subject":"Hello","body":"Message","extra":true}'), {
    subject: 'Hello', body: 'Message',
  });
  assert.deepEqual(parseAiOutput('```json\n{"subject":"","body":"Summary"}\n```'), {
    subject: '', body: 'Summary',
  });
});

test('AI output parser gives stable errors for empty, malformed, and invalid payloads', () => {
  assert.throws(() => parseAiOutput(undefined), /empty response/);
  assert.throws(() => parseAiOutput('not JSON'), /unreadable response/);
  assert.throws(() => parseAiOutput('{"subject":[],"body":"text"}'), /unexpected format/);
  assert.throws(() => parseAiOutput('{"subject":" ","body":" "}'), /unexpected format/);
  assert.throws(() => parseAiOutput(JSON.stringify({ subject: '', body: 'x'.repeat(20_001) })), /unexpected format/);
});
