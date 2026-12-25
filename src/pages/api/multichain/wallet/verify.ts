import type { APIRoute } from 'astro';
import { handleVerifyWalletOwnership, MULTICHAIN_CORS_HEADERS } from '../../../../server/multichainHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) =>
  handleVerifyWalletOwnership(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: MULTICHAIN_CORS_HEADERS });
