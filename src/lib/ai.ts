import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { Output } from './schemas';
import { buildPrompt, systemInstruction } from './prompts.mjs';

const outputSchema = z.object({
  subject: z.string().max(5000),
  body: z.string().max(20_000),
}).refine((value) => value.subject.trim().length > 0 || value.body.trim().length > 0);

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
  const raw = response.text;
  if (!raw) throw new Error('Gemini returned an empty response. Please try again.');
  let decoded: unknown;
  try { decoded = JSON.parse(raw); } catch { throw new Error('Gemini returned an unreadable response. Please try again.'); }
  const parsed = outputSchema.safeParse(decoded);
  if (!parsed.success) throw new Error('Gemini returned a response in an unexpected format. Please try again.');
  return parsed.data;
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
