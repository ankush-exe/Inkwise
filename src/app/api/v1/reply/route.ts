import { NextRequest } from 'next/server';
import { handle } from '../../../../lib/api';
import { replySchema } from '../../../../lib/schemas';
import { reply } from '../../../../lib/ai';
export const runtime = 'nodejs';
export const maxDuration = 40;
export async function POST(req: NextRequest) { return handle(req, replySchema, reply, { external: true, scope: 'reply', event: 'reply.generated' }); }
