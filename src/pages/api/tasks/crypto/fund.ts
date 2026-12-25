import type { APIRoute } from 'astro';
import { handleFundCryptoTask } from '../../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;
export const POST: APIRoute = async ({ request, locals }) =>
  handleFundCryptoTask(request, resolveServerEnv(locals));
