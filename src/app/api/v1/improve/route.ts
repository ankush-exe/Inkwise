import { NextRequest } from 'next/server';
import { handle } from '../../../../lib/api';
import { improveSchema } from '../../../../lib/schemas';
import { improve } from '../../../../lib/ai';
export const runtime = 'nodejs';
export const maxDuration = 40;
export async function POST(req: NextRequest) { return handle(req, improveSchema, improve, { external: true, scope: 'improve', event: 'email.improved' }); }
