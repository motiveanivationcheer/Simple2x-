import type { APIRoute } from 'astro';
import { handleCryptoWithdrawalRequest } from '../../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;
export const POST: APIRoute = async ({ request, locals }) =>
  handleCryptoWithdrawalRequest(request, resolveServerEnv(locals));
