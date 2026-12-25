import type { APIRoute } from 'astro';
import { handleRecordCloudinaryImage, CLOUDINARY_CORS_HEADERS } from '../../../server/cloudinaryProcessor';
import { resolveServerEnv } from '../../../lib/database';

export const prerender = false;

export const OPTIONS: APIRoute = async () => {
  return new Response(null, { status: 204, headers: CLOUDINARY_CORS_HEADERS });
};

export const POST: APIRoute = async ({ request, locals }) => {
  return handleRecordCloudinaryImage(request, resolveServerEnv(locals));
};
