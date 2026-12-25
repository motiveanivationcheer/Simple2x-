import type { APIRoute } from 'astro';
import { handleAdminCryptoTasksOverview } from '../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;
export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminCryptoTasksOverview(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Cache-Control': 'no-store',
    },
  });
