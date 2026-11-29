import { NextRequest } from 'next/server';
import { handle } from '../../../../lib/api';
import { summarizeSchema } from '../../../../lib/schemas';
import { summarize } from '../../../../lib/ai';
export const runtime = 'nodejs';
export const maxDuration = 35;
export async function POST(req: NextRequest) { return handle(req, summarizeSchema, x => summarize(x.text), { external: false, scope: 'summarize' }); }
