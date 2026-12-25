import type { APIRoute } from 'astro';
import { handleMultichainNetworks, MULTICHAIN_CORS_HEADERS } from '../../../server/multichainHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals }) =>
  handleMultichainNetworks(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: MULTICHAIN_CORS_HEADERS });
