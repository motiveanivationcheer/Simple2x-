import type { APIRoute } from 'astro';
import { HEALTH_CORS_HEADERS, handleDbHealth } from '../../../server/healthHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: HEALTH_CORS_HEADERS });

export const GET: APIRoute = async ({ request, locals }) =>
  handleDbHealth(request, resolveServerEnv(locals));
