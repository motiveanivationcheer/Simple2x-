import type { APIRoute } from 'astro';
import { DEV_CORS_HEADERS, handlePublicV1Quote } from '../../../server/developerHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) =>
  handlePublicV1Quote(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: DEV_CORS_HEADERS });
