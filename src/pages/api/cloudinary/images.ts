import type { APIRoute } from 'astro';
import { handleListCloudinaryImages, CLOUDINARY_CORS_HEADERS } from '../../../server/cloudinaryProcessor';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => {
  return new Response(null, { status: 204, headers: CLOUDINARY_CORS_HEADERS });
};

export const GET: APIRoute = async ({ request, locals }) => {
  return handleListCloudinaryImages(request, resolveServerEnv(locals));
};
