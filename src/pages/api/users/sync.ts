import type { APIRoute } from 'astro';
import { BNB_CORS_HEADERS, handleUserSync } from '../../../server/bnbApiHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: BNB_CORS_HEADERS });
export const POST: APIRoute = async ({ request, locals }) => handleUserSync(request, resolveServerEnv(locals));
