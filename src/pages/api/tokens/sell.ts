import type { APIRoute } from 'astro';
import { MARKETPLACE_CORS_HEADERS, handleSellToken } from '../../../server/marketplaceHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: MARKETPLACE_CORS_HEADERS });
export const POST: APIRoute = async ({ request, locals }) => handleSellToken(request, resolveServerEnv(locals));
