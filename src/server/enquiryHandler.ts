// Support Enquiry & Resolution Handler for INTERCOOLER & SERVICE ("REQUEST FOR ENQUIRIES")
import { verifyFirebaseToken, requireAdmin, isAdminEmail } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  createNotification,
} from '../lib/database';
import { writeAuditLog } from './commissionService';
import { checkRateLimit, getClientIp } from './rateLimit';
import { buildSignedImageUrl } from './mediaToken';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

const VALID_CATEGORIES = new Set([
  'General',
  'Payment',
  'Task',
  'Account Activation',
  'Withdrawal',
  'Marketplace',
]);

const VALID_STATUSES = new Set(['Submitted', 'Under review', 'Responded', 'Resolved']);

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function isSafeAttachmentUrl(url?: string | null): boolean {
  if (!url) return true;
  const s = String(url).trim();
  if (!s) return true;
  if (s.startsWith('data:') || s.toLowerCase().startsWith('javascript:')) return false;
  return s.startsWith('https://res.cloudinary.com/') || s.startsWith('/api/image/');
}

export async function handleListEnquiries(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required to track enquiries.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const isAdmin = isAdminEmail(auth.user.email, resolved);
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get('status');
    const categoryFilter = url.searchParams.get('category');

    const clauses: string[] = [];
    const bindings: any[] = [];
    if (!isAdmin) {
      clauses.push('(user_id = ? OR LOWER(email) = ?)');
      bindings.push(auth.user.uid, String(auth.user.email || '').toLowerCase());
    }
    if (statusFilter && VALID_STATUSES.has(statusFilter)) {
      clauses.push('status = ?');
      bindings.push(statusFilter);
    }
    if (categoryFilter && VALID_CATEGORIES.has(categoryFilter)) {
      clauses.push('category = ?');
      bindings.push(categoryFilter);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rowsRes = await db
      .prepare(`SELECT * FROM enquiries ${whereSql} ORDER BY updated_at DESC, created_at DESC LIMIT 200`)
      .bind(...bindings)
      .all()
      .catch(() => ({ results: [] }));

    const enquiryRows: any[] = rowsRes?.results || [];
    if (enquiryRows.length === 0) {
      return jsonRes({ success: true, enquiries: [] });
    }

    const respRes = await db
      .prepare('SELECT * FROM enquiry_responses ORDER BY created_at ASC LIMIT 1000')
      .all()
      .catch(() => ({ results: [] }));
    const responsesByEnq = new Map<string, any[]>();
    for (const r of respRes?.results || []) {
      const list = responsesByEnq.get(r.enquiry_id) || [];
      list.push(r);
      responsesByEnq.set(r.enquiry_id, list);
    }

    const enriched = await Promise.all(
      enquiryRows.map(async (e) => {
        const viewUrl = e.attachment_url
          ? await buildSignedImageUrl(db, resolved, e.attachment_url, auth.user!.uid, 7200)
          : null;
        return {
          ...e,
          attachment_url: viewUrl || e.attachment_url || null,
          responses: responsesByEnq.get(e.id) || [],
        };
      })
    );

    return jsonRes({ success: true, enquiries: enriched });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load enquiries.' }, 500);
  }
}

export async function handleCreateEnquiry(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const ip = getClientIp(request);
    const rl = checkRateLimit(`enq_create:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    let authUid: string | null = null;
    let authEmail = '';
    let authName = '';

    if (authHeader) {
      const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
        allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
      });
      if (auth.success && auth.user) {
        authUid = auth.user.uid;
        authEmail = auth.user.email || '';
        authName = auth.user.name || '';
      }
    }

    const body: any = await request.json().catch(() => ({}));
    let fullName = String(body.fullName || body.full_name || authName || '').trim();
    let email = String(body.email || authEmail || '').trim().toLowerCase();
    const category = String(body.category || 'General').trim();
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();
    const attachmentUrl = body.attachmentUrl || body.attachment_url ? String(body.attachmentUrl || body.attachment_url).trim() : null;
    const attachmentPublicId = body.attachmentPublicId || body.attachment_public_id ? String(body.attachmentPublicId || body.attachment_public_id).trim() : null;

    if (authUid) {
      const userRow: any = await db
        .prepare('SELECT id, full_name, name, email FROM users WHERE id = ?')
        .bind(authUid)
        .first()
        .catch(() => null);
      if (userRow) {
        if (!fullName) fullName = userRow.full_name || userRow.name || '';
        if (!email) email = String(userRow.email || '').toLowerCase();
      }
    }

    if (fullName.length < 2 || fullName.length > 120) {
      return jsonRes({ success: false, error: 'Full Name must be 2–120 characters.' }, 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonRes({ success: false, error: 'A valid Email address is required.' }, 400);
    }
    if (!VALID_CATEGORIES.has(category)) {
      return jsonRes({ success: false, error: 'Select a valid Enquiry Category.' }, 400);
    }
    if (subject.length < 3 || subject.length > 180) {
      return jsonRes({ success: false, error: 'Subject must be 3–180 characters.' }, 400);
    }
    if (message.length < 10 || message.length > 4000) {
      return jsonRes({ success: false, error: 'Message must be 10–4,000 characters.' }, 400);
    }
    if (!isSafeAttachmentUrl(attachmentUrl)) {
      return jsonRes({ success: false, error: 'Attachment URL must come from the signed Cloudinary uploader.' }, 400);
    }

    const enquiryId = `enq_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO enquiries (
           id, user_id, full_name, email, category, subject, message,
           attachment_url, attachment_public_id, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?, ?)`
      )
      .bind(
        enquiryId,
        authUid,
        fullName,
        email,
        category,
        subject,
        message,
        attachmentUrl,
        attachmentPublicId,
        nowIso,
        nowIso
      )
      .run();

    // Notify primary admin in-app
    const adminRow: any = await db
      .prepare(`SELECT id FROM users WHERE role = 'admin' OR LOWER(email) = 'bunnysusanfabio@gmail.com' LIMIT 1`)
      .first()
      .catch(() => null);
    if (adminRow?.id) {
      await createNotification(
        db,
        adminRow.id,
        `New Enquiry [${category}]`,
        `${fullName} (${email}) submitted: "${subject}"`,
        'enquiry'
      );
    }

    await writeAuditLog(db, {
      actorUserId: authUid,
      actorEmail: email,
      action: 'enquiry_submitted',
      entityType: 'enquiry',
      entityId: enquiryId,
      ipAddress: ip,
      details: `Enquiry [${category}] "${subject}" submitted by ${email}`,
    });

    const created: any = await db.prepare('SELECT * FROM enquiries WHERE id = ?').bind(enquiryId).first();
    const signedAttachment = created?.attachment_url && authUid
      ? await buildSignedImageUrl(db, resolved, created.attachment_url, authUid, 7200)
      : created?.attachment_url;

    return jsonRes({
      success: true,
      enquiry: {
        ...created,
        attachment_url: signedAttachment || created?.attachment_url || null,
        responses: [],
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Could not submit enquiry.' }, 500);
  }
}

export async function handleAdminEnquiryUpdate(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const adminCheck = await requireAdmin(authHeader, resolved, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
      env: resolved,
    });
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes({ success: false, error: adminCheck.error || 'Admin access required.' }, adminCheck.status);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const enquiryId = String(body.enquiryId || body.id || '').trim();
    const replyMessage = String(body.replyMessage || body.message || '').trim();
    const requestedStatus = String(body.status || '').trim();

    if (!enquiryId) return jsonRes({ success: false, error: 'enquiryId is required.' }, 400);

    const enquiry: any = await db.prepare('SELECT * FROM enquiries WHERE id = ?').bind(enquiryId).first();
    if (!enquiry) return jsonRes({ success: false, error: 'Enquiry not found.' }, 404);

    const nextStatus = VALID_STATUSES.has(requestedStatus)
      ? requestedStatus
      : replyMessage
      ? 'Responded'
      : enquiry.status;

    const nowIso = new Date().toISOString();

    if (replyMessage) {
      const respId = `enqr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      await db
        .prepare(
          `INSERT INTO enquiry_responses (
             id, enquiry_id, responder_user_id, responder_email, responder_role, message, status_after, created_at
           ) VALUES (?, ?, ?, ?, 'admin', ?, ?, ?)`
        )
        .bind(
          respId,
          enquiryId,
          adminCheck.user.uid,
          adminCheck.user.email,
          replyMessage,
          nextStatus,
          nowIso
        )
        .run();
    }

    await db
      .prepare('UPDATE enquiries SET status = ?, updated_at = ? WHERE id = ?')
      .bind(nextStatus, nowIso, enquiryId)
      .run();

    if (enquiry.user_id) {
      await createNotification(
        db,
        enquiry.user_id,
        `Enquiry Update: ${nextStatus}`,
        replyMessage
          ? `Admin replied to "${enquiry.subject}": ${replyMessage.slice(0, 140)}`
          : `Your enquiry "${enquiry.subject}" status is now ${nextStatus}.`,
        'enquiry'
      );
    }

    await db
      .prepare(
        `INSERT INTO moderation_records (id, entity_type, entity_id, action, reason, moderator_user_id, moderator_email, previous_status, next_status, created_at)
         VALUES (?, 'enquiry', ?, 'admin_enquiry_updated', ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `mod_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        enquiryId,
        replyMessage || `Updated status to ${nextStatus}`,
        adminCheck.user.uid,
        adminCheck.user.email,
        enquiry.status,
        nextStatus,
        nowIso
      )
      .run()
      .catch(() => {});

    await writeAuditLog(db, {
      actorUserId: adminCheck.user.uid,
      actorEmail: adminCheck.user.email,
      action: 'admin_enquiry_updated',
      entityType: 'enquiry',
      entityId: enquiryId,
      ipAddress: getClientIp(request),
      details: `Updated enquiry ${enquiryId} status=${nextStatus}${replyMessage ? ' with reply' : ''}`,
    });

    return jsonRes({ success: true, enquiryId, status: nextStatus });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to update enquiry.' }, 500);
  }
}
