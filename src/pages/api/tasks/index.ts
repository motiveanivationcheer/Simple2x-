import type { APIRoute } from 'astro';
import { BNB_CORS_HEADERS } from '../../../server/bnbApiHandler';
import { handleListTasks } from '../../../server/taskHandler';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: BNB_CORS_HEADERS });
export const GET: APIRoute = async ({ request, locals }) => handleListTasks(request, resolveServerEnv(locals));
