import { NextRequest } from 'next/server';
import { handle } from '../../../../lib/api';
import { subjectSchema } from '../../../../lib/schemas';
import { subjects } from '../../../../lib/ai';
export const runtime = 'nodejs';
export const maxDuration = 35;
export async function POST(req: NextRequest) { return handle(req, subjectSchema, x => subjects(x.purpose, x.context)); }
