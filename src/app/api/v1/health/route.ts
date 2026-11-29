import { NextResponse } from 'next/server';
export async function GET() { return NextResponse.json({status:'ok', service:'Correspond AI API', version:'v1', aiConfigured:Boolean(process.env.GEMINI_API_KEY)}); }
