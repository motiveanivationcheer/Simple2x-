import type { APIRoute } from 'astro';
import { DEV_CORS_HEADERS, handlePublicV1Networks } from '../../../server/developerHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals }) =>
  handlePublicV1Networks(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: DEV_CORS_HEADERS });
