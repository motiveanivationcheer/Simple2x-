import type { APIRoute } from 'astro';
import {
  handleAdminTreasuryGet,
  handleAdminTreasuryUpdate,
} from '../../../server/adminMultichainHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const GET: APIRoute = async ({ request, locals }) =>
  handleAdminTreasuryGet(request, resolveServerEnv(locals));

export const POST: APIRoute = async ({ request, locals }) =>
  handleAdminTreasuryUpdate(request, resolveServerEnv(locals));

export const OPTIONS: APIRoute = async () =>
  new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Cache-Control': 'no-store',
    },
  });
