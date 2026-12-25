import type { APIRoute } from 'astro';
import { LOCATION_CORS_HEADERS, handleAdminLocations } from '../../../server/locationHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: LOCATION_CORS_HEADERS });
export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminLocations(request, resolveServerEnv(locals));
