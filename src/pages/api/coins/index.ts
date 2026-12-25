import type { APIRoute } from 'astro';
import { COIN_CORS_HEADERS, handleListCoins } from '../../../server/coinHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: COIN_CORS_HEADERS });
export const GET: APIRoute = async ({ request, locals }) => handleListCoins(request, resolveServerEnv(locals));
