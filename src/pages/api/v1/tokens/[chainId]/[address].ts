import type { APIRoute } from 'astro';
import { DEV_CORS_HEADERS, handlePublicV1TokenDetail } from '../../../../../server/developerHandler';
import { resolveServerEnv } from '../../../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals, params }) =>
  handlePublicV1TokenDetail(request, resolveServerEnv(locals), params.chainId || '', params.address || '');

export const OPTIONS: APIRoute = async () =>
  new Response(null, { status: 204, headers: DEV_CORS_HEADERS });
