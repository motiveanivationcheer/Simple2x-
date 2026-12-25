import type { APIRoute } from 'astro';
import { ADMIN_MC_CORS, handleAdminMultichainOverview } from '../../../../server/adminMultichainHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminMultichainOverview(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: ADMIN_MC_CORS });
