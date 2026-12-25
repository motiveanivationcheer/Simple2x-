import type { APIRoute } from 'astro';
import { handleCryptoTaskDashboard } from '../../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;
export const GET: APIRoute = async ({ request, locals }) =>
  handleCryptoTaskDashboard(request, resolveServerEnv(locals));
