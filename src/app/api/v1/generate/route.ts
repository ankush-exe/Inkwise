import { NextRequest } from 'next/server';
import { handle } from '../../../../lib/api';
import { generateSchema } from '../../../../lib/schemas';
import { generate } from '../../../../lib/ai';
export const runtime = 'nodejs';
export const maxDuration = 40;
export async function POST(req: NextRequest) { return handle(req, generateSchema, generate, { external: true, scope: 'generate', event: 'email.generated' }); }
