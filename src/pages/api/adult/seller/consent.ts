import type { APIRoute } from 'astro';
import { ADULT_CORS_HEADERS, handleCreateConsentRecord } from '../../../../server/adultMarketplaceHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: ADULT_CORS_HEADERS });
export const POST: APIRoute = async ({ request, locals }) => handleCreateConsentRecord(request, resolveServerEnv(locals));
