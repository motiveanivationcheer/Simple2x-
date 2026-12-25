import type { APIRoute } from 'astro';
import { ADULT_CORS_HEADERS, handleListAdultListings } from '../../../server/adultMarketplaceHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: ADULT_CORS_HEADERS });
export const GET: APIRoute = async ({ request, locals }) => handleListAdultListings(request, resolveServerEnv(locals));
