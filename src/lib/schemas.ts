import { z } from 'zod';
const short = (max=2000) => z.string().trim().min(1).max(max);
export const generateSchema = z.object({ recipient: short(200), purpose: short(500), context: z.string().trim().max(5000).optional().default(''), tone: z.enum(['Professional','Formal','Polite','Friendly','Concise','Assertive']).default('Professional'), length: z.enum(['Short','Medium','Detailed']).default('Medium'), instructions: z.string().trim().max(2000).optional().default('') });
export const improveSchema = z.object({ text: short(10000), tone: z.enum(['Professional','Formal','Polite','Friendly','Concise','Assertive']).optional().default('Professional') });
export const replySchema = z.object({ original: short(10000), response: short(3000), tone: z.enum(['Professional','Formal','Polite','Friendly','Concise','Assertive']).default('Professional') });
export const summarizeSchema = z.object({ text: short(20000) });
export type Output = { subject: string; body: string };
export const subjectSchema = z.object({ purpose: short(500), context: z.string().trim().max(3000).optional().default('') });
