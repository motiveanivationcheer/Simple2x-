import type { APIContext } from 'astro';
import { resolveServerEnv } from '../lib/database';

export function buildWorkerEnv(locals: any): Record<string, any> {
  return resolveServerEnv(locals);
}

export function adaptPagesHandler(
  handler?: (ctx: { request: Request; env: any; params: Record<string, any> }) => Promise<Response>
) {
  return async ({ request, locals, params }: APIContext) => {
    if (!handler) {
      return new Response(JSON.stringify({ success: false, error: 'Method not implemented.' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return handler({
      request,
      env: resolveServerEnv(locals),
      params: (params || {}) as Record<string, any>,
    });
  };
}
