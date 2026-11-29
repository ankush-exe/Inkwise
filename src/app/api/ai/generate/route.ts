import { NextRequest } from 'next/server';
import { handle } from '../../../../lib/api';
import { generateSchema } from '../../../../lib/schemas';
import { generate } from '../../../../lib/ai';
export const runtime = 'nodejs';
export const maxDuration = 35;
export async function POST(req: NextRequest) { return handle(req, generateSchema, generate, { external: false, scope: 'generate' }); }
