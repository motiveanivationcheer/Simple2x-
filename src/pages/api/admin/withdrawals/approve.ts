import type { APIRoute } from 'astro';
import { ADMIN_CORS_HEADERS, handleAdminWithdrawalAction } from '../../../../server/adminHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: ADMIN_CORS_HEADERS });
export const POST: APIRoute = async ({ request, locals }) =>
  handleAdminWithdrawalAction(request, resolveServerEnv(locals), 'approve');
