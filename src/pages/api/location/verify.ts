import type { APIRoute } from 'astro';
import { LOCATION_CORS_HEADERS, handleVerifyOrUpdateLocation } from '../../../server/locationHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: LOCATION_CORS_HEADERS });
export const POST: APIRoute = async ({ request, locals }) =>
  handleVerifyOrUpdateLocation(request, resolveServerEnv(locals));
