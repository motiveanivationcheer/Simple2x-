import type { APIRoute } from 'astro';
import { adaptPagesHandler } from '../../../../../server/pagesAdapter';
import { ADULT_CORS_HEADERS, handleStreamAdultVideo } from '../../../../../server/adultMarketplaceHandler';

export const prerender = false;

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: ADULT_CORS_HEADERS });
export const GET: APIRoute = adaptPagesHandler(({ request, env, params }) =>
  handleStreamAdultVideo(request, env, String(params?.id || ''))
);
