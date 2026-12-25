import type { APIRoute } from 'astro';
import { handleVerifyCryptoPayout } from '../../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;
export const POST: APIRoute = async ({ request, locals }) =>
  handleVerifyCryptoPayout(request, resolveServerEnv(locals));
