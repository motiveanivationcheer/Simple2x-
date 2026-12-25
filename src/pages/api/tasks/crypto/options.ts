import type { APIRoute } from 'astro';
import { handleCryptoTaskOptions } from '../../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;
export const GET: APIRoute = async ({ request, locals }) =>
  handleCryptoTaskOptions(request, resolveServerEnv(locals));
