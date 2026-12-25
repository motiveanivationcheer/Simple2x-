import type { APIRoute } from 'astro';
import { verifyFirebaseToken } from '../../server/auth';
import { resolveServerEnv, ensureDatabaseSchema, requireDatabaseResponse } from '../../lib/database';

export const prerender = false;

const CORS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export const OPTIONS: APIRoute = async () => new Response(null, { status: 204, headers: CORS });

export const GET: APIRoute = async ({ request, locals }) => {
  try {
    const env = resolveServerEnv(locals);
    const missingDb = requireDatabaseResponse(env, CORS);
    if (missingDb) return missingDb;

    const auth = await verifyFirebaseToken(
      request.headers.get('Authorization'),
      env.FIREBASE_PROJECT_ID,
      { allowDevSynthetic: Boolean(env.ALLOW_DEV_SYNTHETIC) }
    );
    if (!auth.success || !auth.user) {
      return new Response(JSON.stringify({ success: false, error: auth.error || 'Authentication required' }), {
        status: 401,
        headers: CORS,
      });
    }

    await ensureDatabaseSchema(env.DB);
    const rows = await env.DB.prepare(
      `SELECT id, user_id, title, message, notification_type, is_read, created_at
       FROM notifications
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
      .bind(auth.user.uid)
      .all();

    const notifications = rows?.results || [];
    const unreadCount = notifications.filter((n: any) => Number(n.is_read) === 0).length;

    return new Response(JSON.stringify({ success: true, notifications, unreadCount }), { headers: CORS });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Failed to fetch notifications' }),
      { status: 500, headers: CORS }
    );
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  try {
    const env = resolveServerEnv(locals);
    const missingDb = requireDatabaseResponse(env, CORS);
    if (missingDb) return missingDb;

    const auth = await verifyFirebaseToken(
      request.headers.get('Authorization'),
      env.FIREBASE_PROJECT_ID,
      { allowDevSynthetic: Boolean(env.ALLOW_DEV_SYNTHETIC) }
    );
    if (!auth.success || !auth.user) {
      return new Response(JSON.stringify({ success: false, error: auth.error || 'Authentication required' }), {
        status: 401,
        headers: CORS,
      });
    }

    await ensureDatabaseSchema(env.DB);
    const body: any = await request.json().catch(() => ({}));
    const notificationId = String(body.id || body.notificationId || '').trim();

    if (notificationId) {
      await env.DB.prepare(
        `UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`
      )
        .bind(notificationId, auth.user.uid)
        .run();
    } else {
      await env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`)
        .bind(auth.user.uid)
        .run();
    }

    return new Response(JSON.stringify({ success: true }), { headers: CORS });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Failed to update notifications' }),
      { status: 500, headers: CORS }
    );
  }
};
