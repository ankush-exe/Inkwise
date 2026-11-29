export const runtime = 'nodejs';
export const maxDuration = 10;
import { NextRequest } from 'next/server';
import { handle } from '../../../../../lib/api';
import { z } from 'zod';
const schema=z.object({});
export async function POST(req:NextRequest){return handle(req,schema,async()=>({message:'Webhook test event delivered.'}),{external:true,scope:'webhooks:test',event:'webhook.test'});}
