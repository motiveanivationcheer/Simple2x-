// White-Labeled Backend-Controlled Image Upload & Access-Gated Proxy Engine for INTERCOOLER & SERVICE
// Keeps storage provider credentials, URLs, and errors strictly internal.
// Enforces owner/employer/admin access control on sensitive task evidence, verification, and enquiry screenshots.

import { verifyFirebaseToken, isAdminEmail } from './auth';
import { ensureDatabaseSchema, ensureUserRecord, resolveServerEnv } from '../lib/database';
import {
  getCloudinaryConfig,
  resolveCloudinaryFolder,
  validateCloudinaryImageInput,
  signCloudinaryParams,
} from './cloudinary';
import { checkRateLimit, getClientIp } from './rateLimit';
import { buildSignedImageUrl, verifyMediaAccessToken } from './mediaToken';
import { fetchWithTimeout } from '../utils/http';

const GENERIC_UPLOAD_ERROR = 'Image upload failed, please try again — SIMPLE 2X.';

const SENSITIVE_CATEGORIES = new Set([
  'task-evidence',
  'payment-proofs',
  'verification',
  'support-attachments',
]);

const IMAGE_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...IMAGE_CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function hasValidImageMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return true;
  }
  // WEBP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return true;
  }
  return false;
}

function hasValidDocumentMagicBytes(bytes: Uint8Array, fileName?: string, fileType?: string): boolean {
  const name = String(fileName || '').toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() || '' : '';
  const mime = String(fileType || '').toLowerCase();
  if (bytes.length < 4) return false;

  // PDF: %PDF-
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return true;
  // DOCX (ZIP): PK\x03\x04
  if (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04 &&
    (ext === 'docx' || mime.includes('wordprocessingml'))
  ) {
    return true;
  }
  // Legacy DOC (OLE CFB): D0 CF 11 E0
  if (
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    (ext === 'doc' || mime === 'application/msword')
  ) {
    return true;
  }
  // Plain text: disallow null bytes (binary disguised as .txt)
  if (ext === 'txt' || mime === 'text/plain') {
    for (let i = 0; i < Math.min(bytes.length, 512); i++) {
      if (bytes[i] === 0) return false;
    }
    return true;
  }
  return false;
}

async function isAuthorizedForSensitiveImage(
  db: any,
  env: any,
  row: any,
  viewerUid: string,
  viewerEmail?: string | null
): Promise<boolean> {
  if (!viewerUid) return false;
  if (viewerEmail && isAdminEmail(viewerEmail, env)) return true;
  if (row.user_id === viewerUid) return true;

  // Check if viewer is Admin stored in DB
  const viewerUser: any = await db
    .prepare('SELECT email, role FROM users WHERE id = ?')
    .bind(viewerUid)
    .first()
    .catch(() => null);
  if (viewerUser && (viewerUser.role === 'admin' || isAdminEmail(viewerUser.email, env))) {
    return true;
  }

  // For task evidence, task documents, or payment proofs, allow the linked Task Creator / Employer
  if (row.category === 'task-evidence' || row.category === 'payment-proofs' || row.category === 'task-documents') {
    if (row.related_id) {
      const taskRow: any = await db
        .prepare('SELECT creator_id FROM tasks WHERE id = ?')
        .bind(row.related_id)
        .first()
        .catch(() => null);
      if (taskRow && taskRow.creator_id === viewerUid) return true;
    }

    const evMatch: any = await db
      .prepare(
        `SELECT t.creator_id
         FROM task_evidence te
         JOIN tasks t ON t.id = te.task_id
         WHERE (te.cloudinary_public_id = ? OR te.asset_url = ?) AND t.creator_id = ?
         LIMIT 1`
      )
      .bind(row.public_id, `/api/image/${row.id}`, viewerUid)
      .first()
      .catch(() => null);
    if (evMatch) return true;

    const proofMatch: any = await db
      .prepare(
        `SELECT t.creator_id
         FROM task_proofs tp
         JOIN tasks t ON t.id = tp.task_id
         WHERE (tp.public_id = ? OR tp.proof_url LIKE ?) AND t.creator_id = ?
         LIMIT 1`
      )
      .bind(row.public_id, `/api/image/${row.id}%`, viewerUid)
      .first()
      .catch(() => null);
    if (proofMatch) return true;

    const subMatch: any = await db
      .prepare(
        `SELECT t.creator_id
         FROM task_submissions s
         JOIN tasks t ON t.id = s.task_id
         WHERE s.evidence_image_url LIKE ? AND t.creator_id = ?
         LIMIT 1`
      )
      .bind(`/api/image/${row.id}%`, viewerUid)
      .first()
      .catch(() => null);
    if (subMatch) return true;
  }

  return false;
}

/**
 * POST /api/image/upload
 * Accepts multipart/form-data (`file`, optional `category`, optional `related_id`),
 * stores the image via server-side signed Cloudinary upload, persists metadata in D1
 * (cloudinary_images + screenshot_submissions + task_evidence when task-related),
 * and returns a white-labeled `/api/image/:id` + signed `view_url`.
 */
export async function handleImageUpload(request: Request, env: any): Promise<Response> {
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

    const rl = checkRateLimit(`img_up:${auth.user.uid}:${getClientIp(request)}`, 25, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: GENERIC_UPLOAD_ERROR }, 429);
    }

    const contentType = request.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      return jsonRes({ success: false, error: 'Please upload an image file using multipart form data.' }, 400);
    }

    const formData = await request.formData();
    const fileEntry = formData.get('file');
    if (!fileEntry || typeof fileEntry === 'string') {
      return jsonRes({ success: false, error: 'No image file provided.' }, 400);
    }

    const file = fileEntry as File;
    const categoryRaw = String(formData.get('category') || formData.get('folder') || 'coin-logos');
    const { category, folder } = resolveCloudinaryFolder(categoryRaw);
    const allowDocuments =
      category === 'task-documents' ||
      String(formData.get('allowDocuments') || formData.get('allow_documents') || '').toLowerCase() === 'true';

    const validation = validateCloudinaryImageInput({
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      allowDocuments,
    });
    if (!validation.valid) {
      return jsonRes({ success: false, error: validation.error || GENERIC_UPLOAD_ERROR }, 400);
    }

    const resourceType: 'image' | 'raw' = validation.resourceType === 'raw' ? 'raw' : 'image';
    const arrayBuffer = await file.arrayBuffer();
    const headerBytes = new Uint8Array(arrayBuffer.slice(0, 512));
    if (resourceType === 'image') {
      if (!hasValidImageMagicBytes(headerBytes)) {
        return jsonRes({ success: false, error: 'Only valid JPG, PNG, and WEBP images are allowed.' }, 400);
      }
    } else if (!hasValidDocumentMagicBytes(headerBytes, file.name, file.type)) {
      return jsonRes({ success: false, error: 'Only valid PDF, DOC, DOCX, and TXT documents are allowed.' }, 400);
    }

    const config = getCloudinaryConfig(resolved);
    if (!config.apiKey || !config.apiSecret) {
      return jsonRes(
        {
          success: false,
          error: 'Cloudinary API signing keys are not configured on the server.',
        },
        503
      );
    }

    const relatedIdRaw = formData.get('related_id') || formData.get('relatedId') || formData.get('taskId');
    const relatedId = relatedIdRaw ? String(relatedIdRaw).trim() : null;
    const submissionIdRaw = formData.get('submission_id') || formData.get('submissionId');
    const submissionId = submissionIdRaw ? String(submissionIdRaw).trim() : null;
    const sourceMode = String(formData.get('source_mode') || formData.get('sourceMode') || 'server_signed').trim();
    const keepExisting =
      category === 'task-documents' ||
      String(formData.get('multi') || formData.get('keep_existing') || '').toLowerCase() === 'true';

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = await signCloudinaryParams({ folder, timestamp }, config.apiSecret);

    const upstreamForm = new FormData();
    upstreamForm.append(
      'file',
      new Blob([arrayBuffer], { type: file.type || (resourceType === 'raw' ? 'application/octet-stream' : 'image/jpeg') }),
      file.name || (resourceType === 'raw' ? 'document.pdf' : 'upload.jpg')
    );
    upstreamForm.append('api_key', config.apiKey);
    upstreamForm.append('timestamp', String(timestamp));
    upstreamForm.append('signature', signature);
    upstreamForm.append('folder', folder);

    const upstreamRes = await fetchWithTimeout(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`,
      {
        method: 'POST',
        body: upstreamForm,
      },
      25000
    );

    const uploadJson: any = await upstreamRes.json().catch(() => null);
    if (!upstreamRes.ok || !uploadJson?.secure_url || !uploadJson?.public_id) {
      console.error('[Cloudinary Upstream Upload Error]', upstreamRes.status, uploadJson);
      return jsonRes({ success: false, error: GENERIC_UPLOAD_ERROR }, 502);
    }

    const internalId = `img_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const appImageUrl = `/api/image/${internalId}`;
    const storageSecureUrl = String(uploadJson.secure_url);
    const publicId = String(uploadJson.public_id);
    const formatStr = String(uploadJson.format || file.name.split('.').pop() || '').toLowerCase();
    const byteCount = Number(uploadJson.bytes || file.size);
    const widthNum = Number(uploadJson.width || 0);
    const heightNum = Number(uploadJson.height || 0);
    const nowIso = new Date().toISOString();
    const defaultStatus =
      category === 'profile-images' ||
      category === 'coin-logos' ||
      category === 'token-logos' ||
      category === 'campaign-images' ||
      category === 'task-instructions' ||
      category === 'product-images'
        ? 'approved'
        : 'pending';

    const userRow: any = await db
      .prepare('SELECT name, full_name, email FROM users WHERE id = ?')
      .bind(auth.user.uid)
      .first()
      .catch(() => null);
    const resolvedEmail = auth.user.email || userRow?.email || '';
    const resolvedName = userRow?.full_name || userRow?.name || auth.user.name || 'Member';
    let evidenceId: string | null = null;

    await db.batch([
      db
        .prepare(
          `INSERT INTO cloudinary_images
           (id, user_id, user_email, user_name, category, folder, public_id, secure_url, format, bytes, width, height, status, related_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          internalId,
          auth.user.uid,
          resolvedEmail,
          resolvedName,
          category,
          folder,
          publicId,
          storageSecureUrl,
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
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `ss_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          auth.user.uid,
          resolvedEmail,
          resolvedName,
          category,
          folder,
          internalId,
          relatedId,
          submissionId,
          publicId,
          storageSecureUrl,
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

    const signedViewUrl = await buildSignedImageUrl(db, resolved, internalId, auth.user.uid, 7200);

    return jsonRes({
      success: true,
      id: internalId,
      evidence_id: evidenceId,
      url: appImageUrl,
      view_url: signedViewUrl || appImageUrl,
      secure_url: appImageUrl,
      public_id: publicId,
      category,
      folder,
      format: formatStr,
      bytes: byteCount,
      width: widthNum,
      height: heightNum,
      status: defaultStatus,
      created_at: nowIso,
    });
  } catch (err) {
    console.error('[Image Upload Proxy Error]', err);
    return jsonRes({ success: false, error: GENERIC_UPLOAD_ERROR }, 500);
  }
}

/**
 * GET /api/image/:id
 * Serves stored images through an INTERCOOLER & SERVICE controlled endpoint without exposing storage provider URLs.
 * Enforces owner / employer / admin authorization on sensitive evidence & KYC/verification documents.
 */
export async function handleGetImage(request: Request, env: any, rawId: string): Promise<Response> {
  try {
    const id = decodeURIComponent(String(rawId || '')).trim();
    if (!id || id.length > 180 || id.includes('..')) {
      return jsonRes({ success: false, error: 'Image not found.' }, 404);
    }

    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) {
      return jsonRes({ success: false, error: 'Image storage unavailable.' }, 503);
    }

    await ensureDatabaseSchema(db);
    let row: any = await db
      .prepare('SELECT id, user_id, category, related_id, public_id, secure_url, format FROM cloudinary_images WHERE id = ? OR public_id = ? LIMIT 1')
      .bind(id, id)
      .first()
      .catch(() => null);

    if (!row) {
      row = await db
        .prepare('SELECT cloudinary_image_id AS id, user_id, category, task_id AS related_id, public_id, secure_url, format FROM screenshot_submissions WHERE cloudinary_image_id = ? OR public_id = ? LIMIT 1')
        .bind(id, id)
        .first()
        .catch(() => null);
    }

    if (!row || !row.secure_url) {
      return jsonRes({ success: false, error: 'Image not found.' }, 404);
    }

    const isSensitive = SENSITIVE_CATEGORIES.has(String(row.category || '').toLowerCase());
    // Earner task-documents attached to a submission (checked via task_proofs) must stay private
    const isLinkedEarnerDoc =
      String(row.category || '').toLowerCase() === 'task-documents'
        ? Boolean(
            await db
              .prepare('SELECT id FROM task_proofs WHERE (public_id = ? OR proof_url LIKE ?) AND worker_id = ? LIMIT 1')
              .bind(row.public_id, `/api/image/${row.id}%`, row.user_id)
              .first()
              .catch(() => null)
          )
        : false;
    if (isSensitive || isLinkedEarnerDoc) {
      const url = new URL(request.url);
      const vt = url.searchParams.get('vt');
      const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');

      let viewerUid = '';
      let viewerEmail: string | null = null;

      if (authHeader) {
        const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
          allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
        });
        if (auth.success && auth.user) {
          viewerUid = auth.user.uid;
          viewerEmail = auth.user.email;
        }
      }

      if (!viewerUid && vt) {
        const verified = await verifyMediaAccessToken(db, resolved, vt, 'image', row.id || id);
        if (verified.valid && verified.payload) {
          viewerUid = verified.payload.sub;
        }
      }

      const allowed = await isAuthorizedForSensitiveImage(db, resolved, row, viewerUid, viewerEmail);
      if (!allowed) {
        return jsonRes(
          {
            success: false,
            error: 'Unauthorized: access to this evidence or verification screenshot is restricted.',
          },
          403
        );
      }
    }

    // Strict SSRF allowlist: only fetch verified HTTPS images from the configured media host
    let parsedTarget: URL;
    try {
      parsedTarget = new URL(String(row.secure_url));
    } catch {
      return jsonRes({ success: false, error: 'Invalid image source.' }, 404);
    }
    if (parsedTarget.protocol !== 'https:' || parsedTarget.hostname !== 'res.cloudinary.com') {
      return jsonRes({ success: false, error: 'Image source blocked.' }, 403);
    }

    const upstream = await fetchWithTimeout(parsedTarget.toString(), {}, 12000);
    if (!upstream.ok || !upstream.body) {
      return jsonRes({ success: false, error: 'Image could not be retrieved.' }, 404);
    }

    const fmt = String(row.format || '').toLowerCase();
    const isRawDoc = String(row.secure_url).includes('/raw/upload/') || ['pdf', 'txt', 'doc', 'docx'].includes(fmt);
    const upstreamType = (upstream.headers.get('content-type') || '').toLowerCase();
    let safeContentType = 'image/jpeg';
    let disposition: string | null = null;
    if (isRawDoc) {
      if (fmt === 'pdf' || upstreamType.includes('pdf')) {
        safeContentType = 'application/pdf';
        disposition = `inline; filename="${encodeURIComponent(row.id)}.pdf"`;
      } else if (fmt === 'txt' || upstreamType.startsWith('text/plain')) {
        safeContentType = 'text/plain; charset=utf-8';
        disposition = `inline; filename="${encodeURIComponent(row.id)}.txt"`;
      } else if (fmt === 'docx' || upstreamType.includes('wordprocessingml')) {
        safeContentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        disposition = `attachment; filename="${encodeURIComponent(row.id)}.docx"`;
      } else {
        safeContentType = 'application/msword';
        disposition = `attachment; filename="${encodeURIComponent(row.id)}.doc"`;
      }
    } else if (upstreamType.startsWith('image/')) {
      safeContentType = upstreamType;
    }

    const headers: Record<string, string> = {
      'Content-Type': safeContentType,
      'Cache-Control': isSensitive || isLinkedEarnerDoc ? 'private, no-store' : 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      ...IMAGE_CORS,
    };
    if (disposition) headers['Content-Disposition'] = disposition;

    return new Response(upstream.body, {
      status: 200,
      headers,
    });
  } catch (err) {
    console.error('[Image Proxy Get Error]', err);
    return jsonRes({ success: false, error: 'Image retrieval failed.' }, 500);
  }
}
