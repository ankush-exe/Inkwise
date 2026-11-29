import { GoogleGenAI } from '@google/genai';
import type { Output } from './schemas';
import { buildPrompt, systemInstruction } from './prompts.mjs';
import { parseAiOutput } from './ai-output.mjs';

function client() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured. Add it to .env.local to enable AI features.');
  return new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: 25_000, retryOptions: { attempts: 1 } },
  });
}

const model = () => process.env.GEMINI_MODEL || 'gemini-3.8-flash';
async function ask(task: Parameters<typeof buildPrompt>[0], input: Record<string, string>): Promise<Output> {
  const response = await client().models.generateContent({
    model: model(),
    contents: buildPrompt(task, input),
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: { subject: { type: 'STRING' }, body: { type: 'STRING' } },
        required: ['subject', 'body'],
      },
      maxOutputTokens: 1200,
      temperature: 0.35,
      httpOptions: { timeout: 25_000, retryOptions: { attempts: 1 } },
    },
  });
  return parseAiOutput(response.text);
}

export const generate = (x: { recipient: string; purpose: string; context: string; tone: string; length: string; instructions: string }) =>
  ask('generate', x);

export const improve = (x: { text: string; tone: string }) =>
  ask('improve', x);

export const reply = (x: { original: string; response: string; tone: string }) =>
  ask('reply', x);

export const summarize = (text: string) =>
  ask('summarize', { text });

export const subjects = (purpose: string, context: string) =>
  ask('subjects', { purpose, context });
