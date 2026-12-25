// Shared Server-Side Cloudinary Signed Upload & Review Processor
// Used by Astro SSR API routes (src/pages/api/cloudinary/*) and Vite dev middleware.

import { verifyFirebaseToken, requireAdmin, isAdminEmail } from './auth';
import { ensureDatabaseSchema, ensureUserRecord, resolveServerEnv } from '../lib/database';
import {
  getCloudinaryConfig,
  resolveCloudinaryFolder,
  validateCloudinaryImageInput,
  signCloudinaryParams,
  destroyCloudinaryAssetOnCloud,
} from './cloudinary';
import { buildSignedImageUrl } from './mediaToken';

export const CLOUDINARY_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CLOUDINARY_CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function ensureCloudinaryTable(db: any) {
  if (!db) return;
  await ensureDatabaseSchema(db);
}

/**
 * POST /api/cloudinary/sign
 * Authenticates user, validates JPG/JPEG/PNG/WEBP + <=10MB + folder category,
 * and returns SHA-1 signed upload parameters (NEVER returns apiSecret).
 */
export async function handleSignCloudinaryUpload(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required before uploading.' }, 401);
    }

    const body: any = await request.json().catch(() => ({}));
    const { category, folder } = resolveCloudinaryFolder(body.category || body.folder);
    const allowDocuments = Boolean(body.allowDocuments || body.allow_documents || category === 'task-documents');
    const validation = validateCloudinaryImageInput({
      fileName: body.fileName || body.file_name,
      fileType: body.fileType || body.file_type || body.mimeType,
      fileSize: body.fileSize ?? body.file_size,
      allowDocuments,
    });
    if (!validation.valid) {
      return jsonRes({ success: false, error: validation.error }, 400);
    }

    const resourceType: 'image' | 'raw' = validation.resourceType === 'raw' ? 'raw' : 'image';
    const config = getCloudinaryConfig(resolved);

    if (!config.apiKey || !config.apiSecret) {
      return jsonRes(
        {
          success: false,
          error: 'Cloudinary API signing keys are not configured on the server. Set CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.',
        },
        503
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign: Record<string, string | number> = {
      folder,
      timestamp,
    };

    const signature = await signCloudinaryParams(paramsToSign, config.apiSecret);

    return jsonRes({
      success: true,
      signed: true,
      cloud_name: config.cloudName,
      api_key: config.apiKey,
      timestamp,
      signature,
      folder,
      category,
      resource_type: resourceType,
      upload_url: `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`,
    });
  } catch (err) {
    console.error('[Cloudinary Sign Error]', err);
    return jsonRes({ success: false, error: 'Image signing failed, please try again — SIMPLE 2X.' }, 500);
  }
}

/**
 * POST /api/cloudinary/record
 * Links a verified Cloudinary secure_url + public_id to the authenticated user in D1
 * across cloudinary_images, screenshot_submissions, and task_evidence.
 */
export async function handleRecordCloudinaryImage(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) {
      return jsonRes({ success: false, error: 'Database unavailable.' }, 503);
    }

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const body: any = await request.json().catch(() => ({}));
    const publicId = String(body.public_id || body.publicId || '').trim();
    const secureUrl = String(body.secure_url || body.secureUrl || '').trim();

    const cfg = getCloudinaryConfig(resolved);
    const expectedPrefix = `https://res.cloudinary.com/${cfg.cloudName}/`;
    if (!publicId) {
      return jsonRes({ success: false, error: 'Cloudinary public_id is required.' }, 400);
    }
    if (!secureUrl || secureUrl.startsWith('data:') || !secureUrl.startsWith(expectedPrefix)) {
      return jsonRes(
        { success: false, error: `Only HTTPS Cloudinary URLs from cloud "${cfg.cloudName}" are allowed.` },
        400
      );
    }

    const { category, folder } = resolveCloudinaryFolder(body.category || body.folder);
    const relatedId =
      body.related_id || body.relatedId || body.taskId
        ? String(body.related_id || body.relatedId || body.taskId).trim()
        : null;
    const submissionId =
      body.submission_id || body.submissionId ? String(body.submission_id || body.submissionId).trim() : null;
    const sourceMode = String(body.source_mode || body.sourceMode || 'cloudinary_signed').trim();
    const keepExisting = Boolean(body.keep_existing || body.multi || category === 'task-documents');
    const defaultStatus =
      category === 'profile-images' ||
      category === 'coin-logos' ||
      category === 'token-logos' ||
      category === 'campaign-images' ||
      category === 'task-instructions' ||
      category === 'product-images'
        ? 'approved'
        : 'pending';
    const nowIso = new Date().toISOString();
    const candidateId = `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    let evidenceId: string | null = null;

    await ensureCloudinaryTable(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const userRow: any = await db
      .prepare('SELECT name, full_name, email FROM users WHERE id = ?')
      .bind(auth.user.uid)
      .first()
      .catch(() => null);

    const existingImg: any = await db
      .prepare('SELECT id, user_id FROM cloudinary_images WHERE public_id = ? LIMIT 1')
      .bind(publicId)
      .first()
      .catch(() => null);

    if (existingImg && existingImg.user_id !== auth.user.uid && !isAdminEmail(auth.user.email, resolved)) {
      return jsonRes({ success: false, error: 'Forbidden: public_id belongs to another user.' }, 403);
    }

    const persistedId = existingImg?.id ? String(existingImg.id) : candidateId;
    const appImageUrl = `/api/image/${persistedId}`;
    const formatStr = String(body.format || '').toLowerCase();
    const byteCount = Number(body.bytes || 0);
    const widthNum = Number(body.width || 0);
    const heightNum = Number(body.height || 0);
    const resolvedEmail = auth.user.email || userRow?.email || '';
    const resolvedName = userRow?.full_name || userRow?.name || auth.user.name || 'Member';

    await db.batch([
      db
        .prepare(
          `INSERT INTO cloudinary_images
           (id, user_id, user_email, user_name, category, folder, public_id, secure_url, format, bytes, width, height, status, related_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(public_id) DO UPDATE SET
             secure_url = excluded.secure_url,
             category = excluded.category,
             folder = excluded.folder,
             format = excluded.format,
             bytes = excluded.bytes,
             width = excluded.width,
             height = excluded.height,
             related_id = COALESCE(excluded.related_id, cloudinary_images.related_id)`
        )
        .bind(
          persistedId,
          auth.user.uid,
          resolvedEmail,
          resolvedName,
          category,
          folder,
          publicId,
          secureUrl,
          formatStr,
          byteCount,
          widthNum,
          heightNum,
          defaultStatus,
          relatedId,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO screenshot_submissions
           (id, user_id, user_email, user_name, category, folder, cloudinary_image_id, task_id, submission_id, public_id, secure_url, app_url, format, bytes, width, height, source_mode, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(public_id) DO UPDATE SET
             secure_url = excluded.secure_url,
             app_url = excluded.app_url,
             category = excluded.category,
             folder = excluded.folder,
             task_id = COALESCE(excluded.task_id, screenshot_submissions.task_id),
             submission_id = COALESCE(excluded.submission_id, screenshot_submissions.submission_id),
             source_mode = excluded.source_mode,
             updated_at = excluded.updated_at`
        )
        .bind(
          `ss_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          auth.user.uid,
          resolvedEmail,
          resolvedName,
          category,
          folder,
          persistedId,
          relatedId,
          submissionId,
          publicId,
          secureUrl,
          appImageUrl,
          formatStr,
          byteCount,
          widthNum,
          heightNum,
          sourceMode,
          defaultStatus,
          nowIso,
          nowIso
        ),
    ]);

    // Persist structured task_evidence row when linked to an existing task
    if ((category === 'task-evidence' || category === 'payment-proofs' || category === 'task-documents') && relatedId) {
      const taskExists = await db
        .prepare('SELECT id FROM tasks WHERE id = ? LIMIT 1')
        .bind(relatedId)
        .first()
        .catch(() => null);

      if (taskExists) {
        if (!keepExisting) {
          await db
            .prepare(
              `UPDATE task_evidence SET status = 'replaced', replaced_at = ?
               WHERE task_id = ? AND user_id = ? AND status = 'attached'`
            )
            .bind(nowIso, relatedId, auth.user.uid)
            .run()
            .catch((err: any) => console.error('[task_evidence replace error]', err));
        }

        evidenceId = `evd_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
        await db
          .prepare(
            `INSERT INTO task_evidence
             (id, task_id, submission_id, user_id, cloudinary_public_id, asset_url, format, bytes, width, height, source_mode, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'attached', ?)`
          )
          .bind(
            evidenceId,
            relatedId,
            submissionId,
            auth.user.uid,
            publicId,
            appImageUrl,
            formatStr,
            byteCount,
            widthNum,
            heightNum,
            sourceMode,
            nowIso
          )
          .run()
          .catch((err: any) => console.error('[task_evidence insert error]', err));
      }
    }

    if (category === 'profile-images') {
      await db
        .prepare('UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?')
        .bind(appImageUrl, nowIso, auth.user.uid)
        .run()
        .catch((err: any) => console.error('[avatar_url update error]', err));
    } else if (category === 'verification') {
      await db
        .prepare('UPDATE users SET activation_proof_url = ?, updated_at = ? WHERE id = ?')
        .bind(appImageUrl, nowIso, auth.user.uid)
        .run()
        .catch((err: any) => console.error('[activation_proof_url update error]', err));
    }

    const signedViewUrl = await buildSignedImageUrl(db, resolved, persistedId, auth.user.uid, 7200);

    return jsonRes({
      success: true,
      id: persistedId,
      url: appImageUrl,
      view_url: signedViewUrl || appImageUrl,
      evidence_id: evidenceId,
      image: {
        id: persistedId,
        user_id: auth.user.uid,
        user_email: resolvedEmail,
        category,
        folder,
        public_id: publicId,
        secure_url: appImageUrl,
        view_url: signedViewUrl || appImageUrl,
        status: defaultStatus,
        created_at: nowIso,
      },
    });
  } catch (err: any) {
    console.error('[Cloudinary Record Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Failed to record Cloudinary image.' }, 500);
  }
}

/**
 * POST /api/cloudinary/delete
 * Prevents unauthorized file deletion: verifies owner or admin, then destroys on Cloudinary & D1.
 */
export async function handleDeleteCloudinaryImage(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) {
      return jsonRes({ success: false, error: 'Database unavailable.' }, 503);
    }

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const body: any = await request.json().catch(() => ({}));
    const publicId = String(body.public_id || body.publicId || '').trim();
    if (!publicId) {
      return jsonRes({ success: false, error: 'public_id is required to delete an image.' }, 400);
    }

    const isAdmin = isAdminEmail(auth.user.email, resolved);
    await ensureCloudinaryTable(db);
    const existing: any = await db
      .prepare('SELECT * FROM cloudinary_images WHERE public_id = ?')
      .bind(publicId)
      .first()
      .catch(() => null);

    if (existing && existing.user_id !== auth.user.uid && !isAdmin) {
      return jsonRes({ success: false, error: 'Forbidden: You cannot delete another user’s image.' }, 403);
    }

    if (!existing && !isAdmin && !publicId.startsWith('intercooler/')) {
      return jsonRes({ success: false, error: 'Forbidden: Unauthorized image deletion attempt.' }, 403);
    }

    const config = getCloudinaryConfig(resolved);
    if (!config.apiKey || !config.apiSecret) {
      return jsonRes({ success: false, error: 'Media service is unavailable right now.' }, 503);
    }

    const isRawAsset =
      String(existing?.secure_url || '').includes('/raw/upload/') ||
      existing?.category === 'task-documents' ||
      String(body.resource_type || '').toLowerCase() === 'raw';
    const destroyRes = await destroyCloudinaryAssetOnCloud(config, publicId, isRawAsset ? 'raw' : 'image');
    if (!destroyRes.success) {
      return jsonRes({ success: false, error: destroyRes.error || 'Could not delete asset.' }, 400);
    }

    const nowIso = new Date().toISOString();
    await db.batch([
      db.prepare('DELETE FROM cloudinary_images WHERE public_id = ?').bind(publicId),
      db.prepare('DELETE FROM screenshot_submissions WHERE public_id = ?').bind(publicId),
      db
        .prepare(`UPDATE task_evidence SET status = 'replaced', replaced_at = ? WHERE cloudinary_public_id = ?`)
        .bind(nowIso, publicId),
    ]);

    return jsonRes({
      success: true,
      deleted: true,
      public_id: publicId,
      result: destroyRes.result,
    });
  } catch (err: any) {
    console.error('[Cloudinary Delete Error]', err);
    return jsonRes({ success: false, error: 'Could not delete image.' }, 500);
  }
}

/**
 * GET /api/cloudinary/images
 * Admin gets all submitted/uploaded Cloudinary images (plus linked proofs/submissions).
 * Non-admin gets only their own images.
 */
export async function handleListCloudinaryImages(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) {
      return jsonRes({ success: false, error: 'Database unavailable.' }, 503);
    }

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const isAdmin = isAdminEmail(auth.user.email, resolved);
    const url = new URL(request.url);
    const categoryFilter = url.searchParams.get('category');
    const statusFilter = url.searchParams.get('status');

    await ensureCloudinaryTable(db);

    const clauses: string[] = [];
    const bindings: any[] = [];
    if (!isAdmin) {
      if (categoryFilter === 'product-images') {
        clauses.push("(status = 'approved' OR user_id = ?)");
        bindings.push(auth.user.uid);
      } else {
        clauses.push('user_id = ?');
        bindings.push(auth.user.uid);
      }
    }
    if (categoryFilter && categoryFilter !== 'all') {
      clauses.push('category = ?');
      bindings.push(categoryFilter);
    }
    if (statusFilter && statusFilter !== 'all') {
      clauses.push('status = ?');
      bindings.push(statusFilter);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const res = await db
      .prepare(`SELECT * FROM cloudinary_images ${whereSql} ORDER BY created_at DESC LIMIT 200`)
      .bind(...bindings)
      .all();

    const sanitizedImages = await Promise.all(
      (res?.results || []).map(async (img: any) => {
        const viewUrl = img?.id ? await buildSignedImageUrl(db, resolved, img.id, auth.user!.uid, 3600) : img?.secure_url;
        return {
          ...img,
          secure_url: img?.id ? `/api/image/${encodeURIComponent(img.id)}` : img?.secure_url,
          view_url: viewUrl || (img?.id ? `/api/image/${encodeURIComponent(img.id)}` : img?.secure_url),
        };
      })
    );

    return jsonRes({
      success: true,
      images: sanitizedImages,
    });
  } catch (err) {
    console.error('[Cloudinary List Error]', err);
    return jsonRes({ success: false, error: 'Failed to load uploaded images.' }, 500);
  }
}

/**
 * POST /api/cloudinary/review
 * Admin-only approve/reject action for submitted task screenshots, verification docs, payment proofs, or support attachments.
 */
export async function handleReviewCloudinaryImage(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) {
      return jsonRes({ success: false, error: 'Database unavailable.' }, 503);
    }

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const adminCheck = await requireAdmin(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
      env: resolved,
    });
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    const body: any = await request.json().catch(() => ({}));
    const id = String(body.id || '').trim();
    const publicId = String(body.public_id || body.publicId || '').trim();
    const status = body.status === 'approved' ? 'approved' : body.status === 'rejected' ? 'rejected' : '';
    const reviewNote = String(body.review_note || body.note || '').trim();

    if ((!id && !publicId) || !status) {
      return jsonRes({ success: false, error: 'Image identifier and valid status (approved | rejected) are required.' }, 400);
    }

    const nowIso = new Date().toISOString();
    await ensureCloudinaryTable(db);

    if (id) {
      await db.batch([
        db
          .prepare('UPDATE cloudinary_images SET status = ?, review_note = ?, reviewed_at = ? WHERE id = ?')
          .bind(status, reviewNote, nowIso, id),
        db
          .prepare(
            'UPDATE screenshot_submissions SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE cloudinary_image_id = ?'
          )
          .bind(status, reviewNote, adminCheck.user.uid, nowIso, nowIso, id),
      ]);
    } else {
      await db.batch([
        db
          .prepare('UPDATE cloudinary_images SET status = ?, review_note = ?, reviewed_at = ? WHERE public_id = ?')
          .bind(status, reviewNote, nowIso, publicId),
        db
          .prepare(
            'UPDATE screenshot_submissions SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE public_id = ?'
          )
          .bind(status, reviewNote, adminCheck.user.uid, nowIso, nowIso, publicId),
      ]);
    }

    return jsonRes({
      success: true,
      status,
      review_note: reviewNote,
      reviewed_at: nowIso,
    });
  } catch (err: any) {
    console.error('[Cloudinary Review Error]', err);
    return jsonRes({ success: false, error: err?.message || 'Failed to update image review status.' }, 500);
  }
}
