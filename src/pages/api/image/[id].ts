import type { APIRoute } from 'astro';
import { adaptPagesHandler } from '../../../server/pagesAdapter';
import { handleGetImage } from '../../../server/imageProxy';

export const prerender = false;

export const GET: APIRoute = adaptPagesHandler(({ request, env, params }) =>
  handleGetImage(request, env, String(params?.id || ''))
);
