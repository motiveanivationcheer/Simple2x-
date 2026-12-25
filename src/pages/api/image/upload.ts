import type { APIRoute } from 'astro';
import { adaptPagesHandler } from '../../../server/pagesAdapter';
import { handleImageUpload } from '../../../server/imageProxy';

export const prerender = false;

export const POST: APIRoute = adaptPagesHandler(({ request, env }) =>
  handleImageUpload(request, env)
);

export const OPTIONS: APIRoute = async () =>
  new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
