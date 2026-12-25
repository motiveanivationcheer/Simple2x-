import type { APIRoute } from 'astro';
import { handleTokenDetail, MARKETPLACE_CORS_HEADERS } from '../../../server/marketplaceHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals, params }) => {
  return handleTokenDetail(request, resolveServerEnv(locals), String(params?.id || ''));
};

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: MARKETPLACE_CORS_HEADERS });
