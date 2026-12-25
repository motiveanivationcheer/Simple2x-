import type { APIRoute } from 'astro';
import { ADMIN_MC_CORS, handleAdminMultichainTokenAction } from '../../../../server/adminMultichainHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) =>
  handleAdminMultichainTokenAction(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: ADMIN_MC_CORS });
