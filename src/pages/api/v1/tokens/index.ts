import type { APIRoute } from 'astro';
import { DEV_CORS_HEADERS, handlePublicV1Tokens } from '../../../../server/developerHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals }) =>
  handlePublicV1Tokens(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: DEV_CORS_HEADERS });
