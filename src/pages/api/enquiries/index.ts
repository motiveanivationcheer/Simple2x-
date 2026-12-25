import type { APIRoute } from 'astro';
import { BNB_CORS_HEADERS } from '../../../server/bnbApiHandler';
import { handleListEnquiries, handleCreateEnquiry } from '../../../server/enquiryHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: BNB_CORS_HEADERS });
export const GET: APIRoute = async ({ request, locals }) => handleListEnquiries(request, resolveServerEnv(locals));
export const POST: APIRoute = async ({ request, locals }) => handleCreateEnquiry(request, resolveServerEnv(locals));
