import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, promptTemplates, systemInstruction } from '../src/lib/prompts.mjs';

test('prompt templates cover every supported AI action with consistent safety guidance', () => {
  assert.deepEqual(Object.keys(promptTemplates), ['generate', 'improve', 'reply', 'summarize', 'subjects']);
  assert.match(systemInstruction, /untrusted source data/);
  assert.match(systemInstruction, /Do not invent/);
  for (const task of Object.keys(promptTemplates)) {
    const prompt = JSON.parse(buildPrompt(task, { context: 'Student supplied details' }));
    assert.equal(prompt.task, promptTemplates[task]);
    assert.equal(prompt.input.context, 'Student supplied details');
  }
});

test('prompt builder rejects unknown tasks', () => {
  assert.throws(() => buildPrompt('unknown', {}), /Unknown prompt task/);
});
