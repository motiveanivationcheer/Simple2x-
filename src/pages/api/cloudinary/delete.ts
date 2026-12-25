import type { APIRoute } from 'astro';
import { handleDeleteCloudinaryImage, CLOUDINARY_CORS_HEADERS } from '../../../server/cloudinaryProcessor';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => {
  return new Response(null, { status: 204, headers: CLOUDINARY_CORS_HEADERS });
};

export const POST: APIRoute = async ({ request, locals }) => {
  return handleDeleteCloudinaryImage(request, resolveServerEnv(locals));
};

export const DELETE: APIRoute = async ({ request, locals }) => {
  return handleDeleteCloudinaryImage(request, resolveServerEnv(locals));
};
