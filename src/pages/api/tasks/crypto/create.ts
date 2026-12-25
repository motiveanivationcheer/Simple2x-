import type { APIRoute } from 'astro';
import { handleCreateCryptoTask } from '../../../../server/cryptoTaskHandler';
import { resolveServerEnv } from '../../../../lib/database';

export const prerender = false;
export const POST: APIRoute = async ({ request, locals }) =>
  handleCreateCryptoTask(request, resolveServerEnv(locals));
