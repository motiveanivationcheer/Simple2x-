import { verifyFirebaseToken, isAdminEmail } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  ensureUserRecord,
  syncUserWallet,
  createNotification,
} from '../lib/database';
import {
  isValidEvmAddress,
  isValidTxHash,
  verifyBnbTransaction,
  roundBnb,
} from '../lib/bnb';
import { getLiveFxSnapshot } from '../lib/fx';
import { calculateFeeBreakdown, PLATFORM_FEE_PERCENT } from './fees';
import { recordDeveloperCommission, createPaymentReceipt, writeAuditLog } from './commissionService';
import { checkRateLimit, getClientIp } from './rateLimit';
import { buildSignedImageUrl } from './mediaToken';
import { ensureCryptoTaskSchema, recordTaskNotification } from '../lib/cryptoTaskSchema';
import { processCryptoSubmissionDecision } from './cryptoTaskHandler';
import { isValidEvmAddress as isValidEvm } from '../lib/bnb';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function isSafeImageOrProofUrl(url?: string | null): boolean {
  if (!url) return true;
  const s = String(url).trim();
  if (!s) return true;
  if (s.startsWith('data:') || s.toLowerCase().startsWith('javascript:')) return false;
  return s.startsWith('https://') || s.startsWith('/api/image/');
}

async function authUser(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
}

export async function handleListTasks(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    await ensureCryptoTaskSchema(db);
    const auth = await authUser(request, env);
    const uid = auth.success && auth.user ? auth.user.uid : '';

    const [fxSnap, tasksRes] = await Promise.all([
      getLiveFxSnapshot(db).catch(() => ({ bnbUsd: 615, bnbNgn: 950000, rates: { NGN: 1, USD: 0.00065 }, source: 'cached' })),
      db
        .prepare(
          `SELECT t.*,
                  COALESCE(e.remaining_escrow_bnb, b.remaining_budget_bnb, t.escrow_budget_bnb, 0) AS remaining_budget_bnb,
                  COALESCE(e.released_escrow_bnb, b.spent_budget_bnb, 0) AS spent_budget_bnb,
                  COALESCE(e.escrow_total_bnb, b.total_budget_bnb, t.escrow_budget_bnb, 0) AS budget_locked_bnb,
                  COALESCE(e.remaining_budget_crypto, t.remaining_budget_crypto) AS remaining_budget_crypto,
                  COALESCE(e.total_budget_crypto, t.total_budget_crypto) AS total_budget_crypto
           FROM tasks t
           LEFT JOIN task_escrow e ON e.task_id = t.id
           LEFT JOIN task_budgets b ON b.task_id = t.id
           ORDER BY t.created_at DESC
           LIMIT 250`
        )
        .all()
        .catch(() => ({ results: [] })),
    ]);

    const allTasks: any[] = tasksRes?.results || [];
    // SECURITY: NEVER show unfunded tasks as available for earning!
    const availableTasks = allTasks.filter((t) => {
      if (t.status !== 'active') return false;
      if (Number(t.completed_workers || 0) >= Number(t.workers_required || 1)) return false;
      if (t.fee_model === 'per_approval_30pct') {
        return t.funding_status === 'funded';
      }
      return Number(t.remaining_budget_bnb ?? 0) >= Number(t.net_worker_reward_bnb || t.reward_bnb || 0) * 0.9;
    });

    let mySubmissions: any[] = [];
    let myCreatedTasks: any[] = [];
    let creatorReviewQueue: any[] = [];
    let myTaskPayments: any[] = [];

    if (uid) {
      const [subRes, payRes, queueRes, proofsRes] = await Promise.all([
        db
          .prepare(
            `SELECT s.*, t.title AS task_title, t.category AS task_category, t.instructions AS task_instructions,
                    t.instructions_file_url, t.reference_image_url, t.supporting_doc_url, t.evidence_requirements, t.task_image_url, t.deadline,
                    t.creator_name, t.reward_ngn AS task_reward_ngn,
                    t.chain_id AS task_chain_id, t.network_name, t.token_symbol AS task_token_symbol,
                    t.token_address AS task_token_address, t.token_decimals AS task_token_decimals,
                    t.gross_reward_per_slot, t.fee_per_slot, t.net_reward_per_slot, t.is_testnet AS task_is_testnet,
                    t.fee_model
             FROM task_submissions s
             JOIN tasks t ON t.id = s.task_id
             WHERE s.worker_id = ?
             ORDER BY COALESCE(s.submitted_at, s.started_at) DESC`
          )
          .bind(uid)
          .all()
          .catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT p.*, t.title AS task_title
             FROM task_payments p
             LEFT JOIN tasks t ON t.id = p.task_id
             WHERE p.worker_id = ? OR p.creator_id = ?
             ORDER BY p.created_at DESC
             LIMIT 100`
          )
          .bind(uid, uid)
          .all()
          .catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT s.*, t.title AS task_title, t.reward_ngn AS task_reward_ngn, t.evidence_requirements,
                    t.chain_id AS task_chain_id, t.network_name, t.token_symbol AS task_token_symbol,
                    t.gross_reward_per_slot, t.fee_per_slot, t.net_reward_per_slot, t.is_testnet AS task_is_testnet,
                    t.fee_model
             FROM task_submissions s
             JOIN tasks t ON t.id = s.task_id
             WHERE t.creator_id = ?
             ORDER BY COALESCE(s.submitted_at, s.started_at) DESC
             LIMIT 250`
          )
          .bind(uid)
          .all()
          .catch(() => ({ results: [] })),
        db
          .prepare(
            `SELECT p.*
             FROM task_proofs p
             LEFT JOIN tasks t ON t.id = p.task_id
             WHERE p.worker_id = ? OR t.creator_id = ?
             ORDER BY p.created_at DESC
             LIMIT 400`
          )
          .bind(uid, uid)
          .all()
          .catch(() => ({ results: [] })),
      ]);

      const proofsBySub = new Map<string, any[]>();
      for (const p of proofsRes?.results || []) {
        const signedView = p.proof_url
          ? (await buildSignedImageUrl(db, resolved, p.proof_url, uid, 7200)) || p.proof_url
          : null;
        const arr = proofsBySub.get(p.submission_id) || [];
        arr.push({ ...p, view_url: signedView });
        proofsBySub.set(p.submission_id, arr);
      }

      const signSubList = async (list: any[]) =>
        Promise.all(
          list.map(async (s) => {
            const viewUrl = s.evidence_image_url
              ? await buildSignedImageUrl(db, resolved, s.evidence_image_url, uid, 7200)
              : null;
            return {
              ...s,
              chain_id: s.chain_id || s.task_chain_id || 56,
              token_symbol: s.token_symbol || s.task_token_symbol || 'BNB',
              token_address: s.token_address || s.task_token_address || 'native',
              token_decimals: s.token_decimals || s.task_token_decimals || 18,
              gross_reward_crypto: s.gross_reward_crypto || s.gross_reward_per_slot || null,
              fee_crypto: s.fee_crypto || s.fee_per_slot || null,
              net_reward_crypto: s.net_reward_crypto || s.net_reward_per_slot || null,
              evidence_image_url: viewUrl || s.evidence_image_url || null,
              raw_evidence_url: s.evidence_image_url || null,
              proofs: proofsBySub.get(s.id) || [],
            };
          })
        );

      mySubmissions = await signSubList(subRes?.results || []);
      myTaskPayments = payRes?.results || [];
      creatorReviewQueue = await signSubList(queueRes?.results || []);
      myCreatedTasks = allTasks.filter((t) => t.creator_id === uid);
    }

    return jsonRes({
      success: true,
      availableTasks,
      mySubmissions,
      myCreatedTasks,
      creatorReviewQueue,
      myTaskPayments,
      liveFx: {
        bnbUsd: fxSnap.bnbUsd,
        bnbNgn: fxSnap.bnbNgn,
        rates: fxSnap.rates,
        source: fxSnap.source,
      },
      commissionPercent: PLATFORM_FEE_PERCENT,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load tasks.' }, 500);
  }
}

export async function handleCreateTask(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`task_create:${auth.user.uid}:${getClientIp(request)}`, 10, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first();
    const isAdmin = isAdminEmail(auth.user.email, resolved);
    if (!user) return jsonRes({ success: false, error: 'User profile not found.' }, 404);
    if (user.account_status === 'suspended' || user.status === 'suspended') {
      return jsonRes({ success: false, error: 'Suspended accounts cannot post tasks.' }, 403);
    }
    if (!isAdmin && user.role !== 'employer') {
      return jsonRes({
        success: false,
        error: 'Employer account required to publish funded tasks.',
      }, 403);
    }
    if (!isAdmin && Number(user.is_activated) !== 1) {
      return jsonRes({
        success: false,
        error: 'Account activation required before posting tasks. Complete activation at /activate-account.',
      }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const category = String(body.category || 'Social & Engagement').trim();
    const instructions = String(body.instructions || '').trim();
    const evidenceReq = String(body.evidenceRequirements || body.evidence_requirements || '').trim();
    const taskImageUrl = body.taskImageUrl ? String(body.taskImageUrl).trim() : '';
    const deadline = String(body.deadline || '').trim();
    const workersRequired = Math.floor(Number(body.workersRequired ?? body.workers_required ?? 0));
    const rewardNgn = Number(body.rewardNgn ?? body.reward_ngn ?? body.paymentPerWorkerNgn ?? 0);
    const fundingMethod = body.fundingMethod === 'bnb_onchain' ? 'bnb_onchain' : 'wallet_balance';
    const txHash = body.txHash ? String(body.txHash).trim() : '';

    if (title.length < 4 || title.length > 120) {
      return jsonRes({ success: false, error: 'Task title must be 4–120 characters.' }, 400);
    }
    if (description.length < 10) {
      return jsonRes({ success: false, error: 'Task description must be at least 10 characters.' }, 400);
    }
    if (instructions.length < 10) {
      return jsonRes({ success: false, error: 'Clear step-by-step instructions are required.' }, 400);
    }
    if (evidenceReq.length < 4) {
      return jsonRes({ success: false, error: 'Specify screenshot or proof requirements.' }, 400);
    }
    if (!Number.isInteger(workersRequired) || workersRequired < 1 || workersRequired > 5000) {
      return jsonRes({ success: false, error: 'Workers required must be between 1 and 5,000.' }, 400);
    }
    if (!Number.isFinite(rewardNgn) || rewardNgn < 50) {
      return jsonRes({ success: false, error: 'Gross funding per worker must be at least NGN 50.' }, 400);
    }
    if (!isSafeImageOrProofUrl(taskImageUrl)) {
      return jsonRes({ success: false, error: 'Invalid task image URL.' }, 400);
    }

    const [fxSnap, config] = await Promise.all([
      getLiveFxSnapshot(db),
      getPlatformConfig(db, resolved),
    ]);

    const grossTotalNgn = Math.round(rewardNgn * workersRequired * 100) / 100;
    const grossSlotBnb = roundBnb(rewardNgn / fxSnap.bnbNgn);
    const grossTotalBnb = roundBnb(grossSlotBnb * workersRequired);
    if (grossSlotBnb <= 0 || grossTotalBnb <= 0) {
      return jsonRes({ success: false, error: 'Unable to calculate live BNB budget from exchange rate.' }, 503);
    }

    // Deduct 30% developer commission ONCE at task funding; allocate 70% to task escrow
    const fundingBreakdown = calculateFeeBreakdown(grossTotalBnb, PLATFORM_FEE_PERCENT);
    const commissionBnb = fundingBreakdown.platformFee;
    const escrowTotalBnb = fundingBreakdown.netAmount;
    const commissionNgn = Math.round(grossTotalNgn * (PLATFORM_FEE_PERCENT / 100) * 100) / 100;
    const escrowTotalNgn = Math.round((grossTotalNgn - commissionNgn) * 100) / 100;

    const netWorkerRewardBnb = roundBnb(escrowTotalBnb / workersRequired);
    const netWorkerRewardNgn = Math.round((escrowTotalNgn / workersRequired) * 100) / 100;

    const userCur = String(user.currency || 'NGN').toUpperCase();
    const rate = fxSnap.rates[userCur] || 1;
    const localRewardAmount = Math.round(netWorkerRewardNgn * rate * 100) / 100;
    const localBudgetAmount = Math.round(grossTotalNgn * rate * 100) / 100;

    const nowIso = new Date().toISOString();
    const taskId = 'tsk_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const budgetId = 'tbg_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const escrowId = 'esc_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const fundingRef = `TSKFUND-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
    let verifiedTxHash: string | null = null;

    if (fundingMethod === 'wallet_balance') {
      const debitRes = await db
        .prepare(
          `UPDATE users
           SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
               locked_budget_balance = ROUND(COALESCE(locked_budget_balance, 0) + ?, 8),
               total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
               updated_at = ?
           WHERE id = ? AND COALESCE(bnb_balance, balance, 0) >= ?`
        )
        .bind(grossTotalBnb, grossTotalBnb, escrowTotalBnb, commissionBnb, nowIso, user.id, grossTotalBnb)
        .run();

      if (Number(debitRes?.meta?.changes ?? 0) !== 1) {
        return jsonRes({
          success: false,
          error: `Insufficient wallet balance to fund task budget (${grossTotalBnb} BNB / ₦${grossTotalNgn.toLocaleString()}). Deposit BNB first or fund directly via MetaMask/WalletConnect.`,
        }, 400);
      }
    } else {
      if (!isValidEvmAddress(config.receivingWallet)) {
        return jsonRes({ success: false, error: 'Treasury BNB wallet is not configured yet.' }, 503);
      }
      if (!isValidTxHash(txHash)) {
        return jsonRes({ success: false, error: 'Valid BSC funding transaction hash (0x...) is required.' }, 400);
      }
      verifiedTxHash = txHash.toLowerCase();
      const [dupTask, dupDep, dupTx] = await Promise.all([
        db.prepare('SELECT id FROM tasks WHERE LOWER(funding_tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
        db.prepare('SELECT id FROM deposits WHERE LOWER(tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
        db.prepare('SELECT id FROM transactions WHERE LOWER(tx_hash) = ?').bind(verifiedTxHash).first().catch(() => null),
      ]);
      if (dupTask || dupDep || dupTx) {
        return jsonRes({ success: false, error: 'Funding transaction hash has already been used.' }, 409);
      }

      const ver = await verifyBnbTransaction({
        rpcUrl: config.rpcUrl,
        txHash: verifiedTxHash,
        expectedChainId: config.chainId,
        expectedTo: config.receivingWallet,
        minValueBnb: roundBnb(grossTotalBnb * 0.98),
        requiredConfirmations: config.requiredConfirmations,
      });
      if (!ver.valid) {
        return jsonRes({ success: false, error: ver.error || 'On-chain task budget funding verification failed.' }, 400);
      }
      await db
        .prepare(
          `UPDATE users
           SET locked_budget_balance = ROUND(COALESCE(locked_budget_balance, 0) + ?, 8),
               total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
               updated_at = ?
           WHERE id = ?`
        )
        .bind(escrowTotalBnb, commissionBnb, nowIso, user.id)
        .run();
    }

    await db.batch([
      db
        .prepare(
          `INSERT INTO tasks (
             id, creator_id, creator_email, creator_name, title, description, category,
             instructions, evidence_requirements, task_image_url, workers_required,
             completed_workers, reward_ngn, reward_bnb, total_budget_ngn, total_budget_bnb,
             escrow_budget_bnb, commission_bnb, net_worker_reward_bnb, net_worker_reward_ngn,
             currency, local_reward_amount, local_budget_amount, deadline,
             funding_method, funding_tx_hash, funding_reference, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`
        )
        .bind(
          taskId,
          user.id,
          user.email,
          user.business_name || user.full_name || user.name || 'Employer',
          title,
          description,
          category,
          instructions,
          evidenceReq,
          taskImageUrl || null,
          workersRequired,
          netWorkerRewardNgn,
          netWorkerRewardBnb,
          grossTotalNgn,
          grossTotalBnb,
          escrowTotalBnb,
          commissionBnb,
          netWorkerRewardBnb,
          netWorkerRewardNgn,
          userCur,
          localRewardAmount,
          localBudgetAmount,
          deadline || null,
          fundingMethod,
          verifiedTxHash,
          fundingRef,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO task_escrow (
             id, task_id, employer_id, gross_funded_bnb, commission_bnb,
             escrow_total_bnb, remaining_escrow_bnb, released_escrow_bnb, refunded_escrow_bnb,
             gross_funded_ngn, escrow_total_ngn, remaining_escrow_ngn,
             funding_reference, funding_tx_hash, status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 'funded', ?, ?)`
        )
        .bind(
          escrowId,
          taskId,
          user.id,
          grossTotalBnb,
          commissionBnb,
          escrowTotalBnb,
          escrowTotalBnb,
          grossTotalNgn,
          escrowTotalNgn,
          escrowTotalNgn,
          fundingRef,
          verifiedTxHash,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO task_budgets (
             id, task_id, creator_id, total_budget_bnb, remaining_budget_bnb,
             spent_budget_bnb, refunded_budget_bnb, total_budget_ngn, remaining_budget_ngn, status, updated_at
           ) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, 'funded', ?)`
        )
        .bind(budgetId, taskId, user.id, escrowTotalBnb, escrowTotalBnb, escrowTotalNgn, escrowTotalNgn, nowIso),
      db
        .prepare(
          `UPDATE employer_accounts
           SET total_funded_bnb = ROUND(COALESCE(total_funded_bnb, 0) + ?, 8),
               total_escrowed_bnb = ROUND(COALESCE(total_escrowed_bnb, 0) + ?, 8),
               campaigns_created = COALESCE(campaigns_created, 0) + 1,
               updated_at = ?
           WHERE user_id = ?`
        )
        .bind(grossTotalBnb, escrowTotalBnb, nowIso, user.id),
      db
        .prepare(
          `INSERT INTO transactions (id, reference, tx_hash, user_id, email, amount, gross_amount, fee_amount, platform_fee, fee, net_amount, currency, chain_id, payment_gateway, payment_method, description, status, transaction_type, created_at, completed_at, verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BNB', ?, 'bnb_chain', ?, ?, 'completed', 'task_funding', ?, ?, ?)`
        )
        .bind(
          'tx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          fundingRef,
          verifiedTxHash,
          user.id,
          user.email,
          grossTotalBnb,
          grossTotalBnb,
          commissionBnb,
          commissionBnb,
          commissionBnb,
          escrowTotalBnb,
          config.chainId,
          fundingMethod,
          `Task Funded "${title}" — Gross: ${grossTotalBnb} BNB (₦${grossTotalNgn.toLocaleString()}), 30% Developer Commission: ${commissionBnb} BNB, 70% Task Escrow: ${escrowTotalBnb} BNB`,
          nowIso,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, reference, tx_hash, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'task_funding', 'task_funding', ?, 'Completed', ?, ?)`
        )
        .bind(
          'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          user.id,
          fundingRef,
          verifiedTxHash,
          grossTotalBnb,
          grossTotalBnb,
          commissionBnb,
          commissionBnb,
          escrowTotalBnb,
          `Funded "${title}": ₦${grossTotalNgn.toLocaleString()} gross → 30% Commission (${commissionBnb} BNB) + 70% Escrow (${escrowTotalBnb} BNB)`,
          nowIso,
          nowIso
        ),
    ]);

    // Record 30% Developer Commission ONCE at Task Funding (never deducted a second time on payout)
    await recordDeveloperCommission(db, {
      sourceType: 'task_funding',
      sourceId: taskId,
      sourceReference: fundingRef,
      payerUserId: user.id,
      payerEmail: user.email,
      grossBnb: grossTotalBnb,
      commissionPercent: PLATFORM_FEE_PERCENT,
      commissionBnb,
      netBnb: escrowTotalBnb,
      grossNgn: grossTotalNgn,
      commissionNgn,
      netNgn: escrowTotalNgn,
      txHash: verifiedTxHash,
      description: `30% Developer Commission on Task Funding "${title}" (${workersRequired} workers, 70% allocated to task escrow)`,
    });

    await syncUserWallet(db, user.id);

    const receipt = await createPaymentReceipt(db, {
      userId: user.id,
      userEmail: user.email,
      transactionType: 'task_funding',
      reference: fundingRef,
      txHash: verifiedTxHash,
      paymentMethod: fundingMethod,
      grossAmount: grossTotalBnb,
      commissionAmount: commissionBnb,
      netAmount: escrowTotalBnb,
      localCurrency: userCur,
      localAmount: localBudgetAmount,
      ngnAmount: grossTotalNgn,
      description: `Funded Task "${title}" (${workersRequired} slots) — 30% Commission (${commissionBnb} BNB) + 70% Worker Escrow (${escrowTotalBnb} BNB)`,
    });

    await writeAuditLog(db, {
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'task_created_and_funded',
      entityType: 'task',
      entityId: taskId,
      ipAddress: getClientIp(request),
      txHash: verifiedTxHash,
      details: `Funded task "${title}": gross=${grossTotalBnb} BNB (₦${grossTotalNgn}), devCommission=${commissionBnb} BNB, escrow=${escrowTotalBnb} BNB`,
    });

    const createdTask = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
    const updatedUser: any = await db.prepare('SELECT bnb_balance, balance FROM users WHERE id = ?').bind(user.id).first();

    return jsonRes({
      success: true,
      task: createdTask,
      escrow: {
        grossBnb: grossTotalBnb,
        commissionBnb,
        escrowBnb: escrowTotalBnb,
        grossNgn: grossTotalNgn,
        commissionNgn,
        escrowNgn: escrowTotalNgn,
        netWorkerRewardBnb,
        netWorkerRewardNgn,
      },
      receipt,
      balance: roundBnb(Number(updatedUser?.bnb_balance ?? updatedUser?.balance ?? 0)),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to publish funded task.' }, 500);
  }
}

export async function handleStartTask(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureCryptoTaskSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first();
    const isAdmin = isAdminEmail(auth.user.email, resolved);
    if (!isAdmin && user?.role === 'employer') {
      return jsonRes({ success: false, error: 'Employer accounts publish tasks; use an Earner account to accept tasks.' }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const taskId = String(body.taskId || '').trim();
    const earnerWalletAddress = String(body.walletAddress || body.earnerWalletAddress || '').trim();
    if (!taskId) return jsonRes({ success: false, error: 'taskId is required.' }, 400);

    const task: any = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
    if (!task) return jsonRes({ success: false, error: 'Task not found.' }, 404);
    if (task.status !== 'active') return jsonRes({ success: false, error: 'This task is no longer active.' }, 400);
    const isCryptoTask = task.fee_model === 'per_approval_30pct';
    if (isCryptoTask && task.funding_status !== 'funded') {
      return jsonRes({ success: false, error: 'Unfunded tasks cannot be accepted until funding is confirmed on-chain.' }, 400);
    }
    if (!isCryptoTask && !isAdmin && Number(user?.is_activated) !== 1) {
      return jsonRes({ success: false, error: 'Activate your Earner account at /activate-account before starting tasks.' }, 403);
    }
    if (task.creator_id === auth.user.uid) {
      return jsonRes({ success: false, error: 'Task creators cannot submit work on their own tasks.' }, 400);
    }
    if (Number(task.completed_workers || 0) >= Number(task.workers_required || 1)) {
      return jsonRes({ success: false, error: 'All worker slots for this task are already filled.' }, 400);
    }

    const existing = await db
      .prepare('SELECT * FROM task_submissions WHERE task_id = ? AND worker_id = ?')
      .bind(taskId, auth.user.uid)
      .first()
      .catch(() => null);
    if (existing) {
      return jsonRes({ success: true, alreadyStarted: true, submission: existing });
    }

    const netWorkerRewardBnb = roundBnb(Number(task.net_worker_reward_bnb || task.reward_bnb || 0));
    const netWorkerRewardNgn = Number(task.net_worker_reward_ngn || task.reward_ngn || 0);
    const subId = 'sub_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const nowIso = new Date().toISOString();
    const safeWallet = earnerWalletAddress && isValidEvm(earnerWalletAddress) ? earnerWalletAddress.toLowerCase() : null;

    await db
      .prepare(
        `INSERT INTO task_submissions (
           id, task_id, worker_id, worker_email, worker_name,
           reward_ngn, reward_bnb, commission_bnb, net_worker_bnb,
           chain_id, token_symbol, token_address, token_decimals, is_testnet,
           gross_reward_crypto, fee_crypto, net_reward_crypto, earner_wallet_address,
           status, started_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'started', ?)`
      )
      .bind(
        subId,
        taskId,
        auth.user.uid,
        auth.user.email,
        user?.full_name || user?.name || 'Earner',
        netWorkerRewardNgn,
        netWorkerRewardBnb,
        netWorkerRewardBnb,
        Number(task.chain_id || 56),
        String(task.token_symbol || 'BNB'),
        String(task.token_address || 'native'),
        Number(task.token_decimals || 18),
        Number(task.is_testnet || 0),
        task.gross_reward_per_slot || null,
        task.fee_per_slot || null,
        task.net_reward_per_slot || null,
        safeWallet,
        nowIso
      )
      .run();

    const submission = await db.prepare('SELECT * FROM task_submissions WHERE id = ?').bind(subId).first();
    return jsonRes({ success: true, submission });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to start task.' }, 500);
  }
}

export async function handleSubmitTaskProof(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`task_sub:${auth.user.uid}:${getClientIp(request)}`, 20, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureCryptoTaskSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const taskId = String(body.taskId || '').trim();
    const proofText = String(body.proofText || body.proof_text || '').trim();
    const proofUrl = body.proofUrl ? String(body.proofUrl).trim() : '';
    const evidenceImageUrl = body.evidenceImageUrl ? String(body.evidenceImageUrl).trim() : '';
    const extraProofs: any[] = Array.isArray(body.proofs) ? body.proofs.slice(0, 8) : [];
    const earnerWalletAddress = String(body.walletAddress || body.earnerWalletAddress || '').trim();
    const safeWallet = earnerWalletAddress && isValidEvm(earnerWalletAddress) ? earnerWalletAddress.toLowerCase() : null;

    if (!taskId) return jsonRes({ success: false, error: 'taskId is required.' }, 400);
    if (proofText.length < 4 && !evidenceImageUrl && !proofUrl && extraProofs.length === 0) {
      return jsonRes({ success: false, error: 'Provide proof details, link, or screenshot before submitting.' }, 400);
    }
    if (!isSafeImageOrProofUrl(evidenceImageUrl) || !isSafeImageOrProofUrl(proofUrl)) {
      return jsonRes({ success: false, error: 'Proof URLs must use HTTPS or the platform image uploader.' }, 400);
    }
    for (const ep of extraProofs) {
      if (ep?.url && !isSafeImageOrProofUrl(String(ep.url))) {
        return jsonRes({ success: false, error: 'All supporting proof URLs must use HTTPS or platform uploads.' }, 400);
      }
    }

    const task: any = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
    if (!task || task.status !== 'active') {
      return jsonRes({ success: false, error: 'Task is not active.' }, 400);
    }
    const isCryptoTask = task.fee_model === 'per_approval_30pct';
    if (isCryptoTask && task.funding_status !== 'funded') {
      return jsonRes({ success: false, error: 'Unfunded tasks cannot accept proof submissions.' }, 400);
    }
    if (task.creator_id === auth.user.uid) {
      return jsonRes({ success: false, error: 'Cannot submit proof on your own task.' }, 400);
    }

    let sub: any = await db
      .prepare('SELECT * FROM task_submissions WHERE task_id = ? AND worker_id = ?')
      .bind(taskId, auth.user.uid)
      .first()
      .catch(() => null);

    const user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first();
    const isAdmin = isAdminEmail(auth.user.email, resolved);
    if (!isAdmin && user?.role === 'employer') {
      return jsonRes({ success: false, error: 'Employer accounts publish tasks; use an Earner account to submit work.' }, 403);
    }
    if (!isCryptoTask && !isAdmin && Number(user?.is_activated) !== 1) {
      return jsonRes({ success: false, error: 'Activate your Earner account before submitting task evidence.' }, 403);
    }

    const netWorkerRewardBnb = roundBnb(Number(task.net_worker_reward_bnb || task.reward_bnb || 0));
    const netWorkerRewardNgn = Number(task.net_worker_reward_ngn || task.reward_ngn || 0);
    const nowIso = new Date().toISOString();
    const primaryImageUrl = evidenceImageUrl || (extraProofs[0]?.url ? String(extraProofs[0].url).trim() : '');
    let attemptNumber = 1;

    if (!sub) {
      const subId = 'sub_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
      await db
        .prepare(
          `INSERT INTO task_submissions (
             id, task_id, worker_id, worker_email, worker_name,
             proof_text, proof_url, evidence_image_url,
             reward_ngn, reward_bnb, commission_bnb, net_worker_bnb,
             chain_id, token_symbol, token_address, token_decimals, is_testnet,
             gross_reward_crypto, fee_crypto, net_reward_crypto, earner_wallet_address,
             status, started_at, submitted_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
        )
        .bind(
          subId,
          taskId,
          auth.user.uid,
          auth.user.email,
          user?.full_name || user?.name || 'Earner',
          proofText,
          proofUrl || null,
          primaryImageUrl || null,
          netWorkerRewardNgn,
          netWorkerRewardBnb,
          netWorkerRewardBnb,
          Number(task.chain_id || 56),
          String(task.token_symbol || 'BNB'),
          String(task.token_address || 'native'),
          Number(task.token_decimals || 18),
          Number(task.is_testnet || 0),
          task.gross_reward_per_slot || null,
          task.fee_per_slot || null,
          task.net_reward_per_slot || null,
          safeWallet,
          nowIso,
          nowIso
        )
        .run();
      sub = await db.prepare('SELECT * FROM task_submissions WHERE id = ?').bind(subId).first();
    } else {
      if (sub.status !== 'started' && sub.status !== 'resubmit_requested') {
        return jsonRes({
          success: false,
          error: `Duplicate submission blocked: your submission is already ${sub.status}.`,
        }, 409);
      }
      const isResubmit = sub.status === 'resubmit_requested';
      attemptNumber = Number(sub.resubmit_count || 0) + (isResubmit ? 2 : 1);
      const upd = await db
        .prepare(
          `UPDATE task_submissions
           SET proof_text = ?,
               proof_url = ?,
               evidence_image_url = COALESCE(NULLIF(?, ''), evidence_image_url),
               earner_wallet_address = COALESCE(NULLIF(?, ''), earner_wallet_address),
               resubmit_count = ?,
               status = 'pending',
               submitted_at = ?
           WHERE id = ? AND status IN ('started', 'resubmit_requested')`
        )
        .bind(
          proofText,
          proofUrl || null,
          primaryImageUrl || '',
          safeWallet || '',
          isResubmit ? Number(sub.resubmit_count || 0) + 1 : Number(sub.resubmit_count || 0),
          nowIso,
          sub.id
        )
        .run();
      if (Number(upd?.meta?.changes ?? 0) !== 1) {
        return jsonRes({ success: false, error: 'Submission was already sent.' }, 409);
      }
      sub = await db.prepare('SELECT * FROM task_submissions WHERE id = ?').bind(sub.id).first();
    }

    const evidencePublicId = String(body.evidencePublicId || body.public_id || '').trim();
    const evidenceFormat = String(body.evidenceFormat || body.format || '').trim();
    const evidenceBytes = Number(body.evidenceBytes || body.bytes || 0);
    const sourceMode = String(body.sourceMode || body.source_mode || 'cloudinary_signed').trim();

    // Persist ALL proof entries into canonical task_proofs table
    const proofEntries: Array<{ url: string; publicId?: string; format?: string; bytes?: number; caption?: string; proofType: string }> = [];
    if (evidenceImageUrl) {
      proofEntries.push({
        url: evidenceImageUrl,
        publicId: evidencePublicId || undefined,
        format: evidenceFormat || undefined,
        bytes: evidenceBytes || 0,
        caption: proofText.slice(0, 180) || 'Primary proof screenshot',
        proofType: 'screenshot',
      });
    }
    for (const ep of extraProofs) {
      const u = String(ep?.url || '').trim();
      if (!u || u === evidenceImageUrl) continue;
      proofEntries.push({
        url: u,
        publicId: ep?.publicId ? String(ep.publicId) : undefined,
        format: ep?.format ? String(ep.format) : undefined,
        bytes: Number(ep?.bytes || 0),
        caption: ep?.caption ? String(ep.caption).slice(0, 180) : 'Supporting image',
        proofType: String(ep?.proofType || 'screenshot'),
      });
    }
    if (proofUrl) {
      proofEntries.push({
        url: proofUrl,
        caption: 'Proof URL link',
        proofType: 'link',
      });
    }

    for (const entry of proofEntries) {
      await db
        .prepare(
          `INSERT INTO task_proofs (
             id, task_id, submission_id, worker_id, proof_type, proof_url, public_id, format, bytes, caption, attempt_number, status, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`
        )
        .bind(
          `prf_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
          taskId,
          sub.id,
          auth.user.uid,
          entry.proofType,
          entry.url,
          entry.publicId || entry.url,
          entry.format || '',
          entry.bytes || 0,
          entry.caption || '',
          attemptNumber,
          nowIso
        )
        .run()
        .catch(() => {});
    }

    if (primaryImageUrl) {
      await db
        .prepare(
          `UPDATE task_evidence
           SET submission_id = ?, status = 'submitted'
           WHERE task_id = ? AND user_id = ? AND status = 'attached'`
        )
        .bind(sub.id, taskId, auth.user.uid)
        .run()
        .catch(() => {});

      const linkedEv = await db
        .prepare(`SELECT id FROM task_evidence WHERE submission_id = ? LIMIT 1`)
        .bind(sub.id)
        .first()
        .catch(() => null);

      if (!linkedEv) {
        await db
          .prepare(
            `INSERT INTO task_evidence
             (id, task_id, submission_id, user_id, cloudinary_public_id, asset_url, format, bytes, width, height, source_mode, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'submitted', ?)`
          )
          .bind(
            `evd_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
            taskId,
            sub.id,
            auth.user.uid,
            evidencePublicId || primaryImageUrl,
            primaryImageUrl,
            evidenceFormat,
            evidenceBytes,
            sourceMode,
            nowIso
          )
          .run()
          .catch(() => {});
      }
    }

    if (!isCryptoTask) {
      await db
        .prepare(
          `UPDATE users SET pending_balance = ROUND(COALESCE(pending_balance, 0) + ?, 8), updated_at = ? WHERE id = ?`
        )
        .bind(netWorkerRewardBnb, nowIso, auth.user.uid)
        .run();
      await syncUserWallet(db, auth.user.uid);
    }

    await recordTaskNotification(db, {
      userId: task.creator_id,
      taskId,
      submissionId: sub.id,
      type: attemptNumber > 1 ? 'proof_resubmitted' : 'proof_submitted',
      title: attemptNumber > 1 ? 'Task Proof Resubmitted' : 'New Task Proof Submitted',
      message: `${user?.full_name || auth.user.email} submitted ${proofEntries.length || 1} proof item(s) for "${task.title}".`,
    });

    await createNotification(
      db,
      task.creator_id,
      'New Task Evidence Submitted',
      `${user?.full_name || auth.user.email} submitted proof for "${task.title}". Review it in Workers/Employer Dashboard.`,
      'task'
    );

    const signedEvidenceUrl = primaryImageUrl
      ? await buildSignedImageUrl(db, resolved, primaryImageUrl, auth.user.uid, 7200)
      : null;

    return jsonRes({
      success: true,
      submission: {
        ...sub,
        evidence_image_url: signedEvidenceUrl || sub.evidence_image_url || null,
      },
      proofsCount: proofEntries.length,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Task submission failed.' }, 500);
  }
}

export async function processSubmissionDecision(
  db: any,
  params: {
    submissionId: string;
    decision: 'approve' | 'reject';
    reviewerId: string;
    reviewerEmail: string;
    isAdmin: boolean;
    reviewNote?: string;
    ipAddress?: string;
  }
): Promise<{ success: boolean; status: number; error?: string; payment?: any; receipt?: any }> {
  await ensureDatabaseSchema(db);

  const sub: any = await db
    .prepare('SELECT * FROM task_submissions WHERE id = ?')
    .bind(params.submissionId)
    .first()
    .catch(() => null);
  if (!sub) return { success: false, status: 404, error: 'Submission not found.' };

  const task: any = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(sub.task_id).first().catch(() => null);
  if (!task) return { success: false, status: 404, error: 'Associated task not found.' };

  if (!params.isAdmin && task.creator_id !== params.reviewerId) {
    return { success: false, status: 403, error: 'Only the task creator or Administrator can review this submission.' };
  }
  if (sub.status !== 'pending') {
    return { success: false, status: 409, error: `Submission is already ${sub.status}.` };
  }

  const nowIso = new Date().toISOString();
  const netExpected = roundBnb(Number(sub.net_worker_bnb || 0));

  if (params.decision === 'reject') {
    const cleanReason = String(params.reviewNote || '').trim();
    if (cleanReason.length < 3) {
      return {
        success: false,
        status: 400,
        error: 'A clear rejection reason (minimum 3 characters) is required when rejecting task evidence.',
      };
    }

    const rej = await db
      .prepare(
        `UPDATE task_submissions
         SET status = 'rejected',
             review_note = ?,
             reviewer_id = ?,
             reviewed_at = ?
         WHERE id = ? AND status = 'pending'`
      )
      .bind(cleanReason, params.reviewerId, nowIso, sub.id)
      .run();
    if (Number(rej?.meta?.changes ?? 0) !== 1) {
      return { success: false, status: 409, error: 'Submission already processed.' };
    }

    await db
      .prepare(`UPDATE task_evidence SET status = 'rejected' WHERE submission_id = ?`)
      .bind(sub.id)
      .run()
      .catch(() => {});

    await db
      .prepare(
        `UPDATE users
         SET pending_balance = ROUND(MAX(0, COALESCE(pending_balance, 0) - ?), 8),
             updated_at = ?
         WHERE id = ?`
      )
      .bind(netExpected, nowIso, sub.worker_id)
      .run();
    await syncUserWallet(db, sub.worker_id);

    await createNotification(
      db,
      sub.worker_id,
      'Task Submission Rejected',
      `Your submission for "${task.title}" was declined: ${cleanReason}`,
      'task'
    );

    await writeAuditLog(db, {
      actorUserId: params.reviewerId,
      actorEmail: params.reviewerEmail,
      action: 'task_submission_rejected',
      entityType: 'task_submission',
      entityId: sub.id,
      ipAddress: params.ipAddress,
      details: `Rejected submission ${sub.id} for task "${task.title}" — Reason: ${cleanReason}`,
    });

    return { success: true, status: 200 };
  }

  // Approve & release allocated escrow slot 100% to Earner (30% developer commission
  // was ALREADY deducted once when the Employer funded the task — never double-deduct!)
  const slotPayoutBnb = roundBnb(Number(sub.net_worker_bnb || task.net_worker_reward_bnb || task.reward_bnb || 0));
  const slotPayoutNgn = Number(sub.reward_ngn || task.net_worker_reward_ngn || task.reward_ngn || 0);

  const escrowRow: any = await db.prepare('SELECT * FROM task_escrow WHERE task_id = ?').bind(task.id).first().catch(() => null);
  const budgetRow: any = await db.prepare('SELECT * FROM task_budgets WHERE task_id = ?').bind(task.id).first().catch(() => null);
  const remainingEscrow = roundBnb(Number(escrowRow?.remaining_escrow_bnb ?? budgetRow?.remaining_budget_bnb ?? 0));

  if (remainingEscrow + 1e-6 < slotPayoutBnb || remainingEscrow <= 0) {
    return { success: false, status: 400, error: 'Remaining task escrow balance is insufficient to pay this submission.' };
  }
  const actualReleaseBnb = roundBnb(Math.min(slotPayoutBnb, remainingEscrow));

  const updSub = await db
    .prepare(
      `UPDATE task_submissions
       SET status = 'approved',
           review_note = ?,
           reviewer_id = ?,
           reviewed_at = ?
       WHERE id = ? AND status = 'pending'`
    )
    .bind(params.reviewNote || 'Approved & Paid from Escrow', params.reviewerId, nowIso, sub.id)
    .run();
  if (Number(updSub?.meta?.changes ?? 0) !== 1) {
    return { success: false, status: 409, error: 'Submission state changed concurrently.' };
  }

  const payId = 'tpay_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const reference = `TSKPAY-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;

  await db.batch([
    db
      .prepare(
        `UPDATE task_escrow
         SET remaining_escrow_bnb = ROUND(MAX(0, remaining_escrow_bnb - ?), 8),
             released_escrow_bnb = ROUND(COALESCE(released_escrow_bnb, 0) + ?, 8),
             remaining_escrow_ngn = ROUND(MAX(0, remaining_escrow_ngn - ?), 2),
             status = CASE WHEN ROUND(remaining_escrow_bnb - ?, 8) <= 0.0000001 THEN 'completed' ELSE 'funded' END,
             updated_at = ?
         WHERE task_id = ?`
      )
      .bind(actualReleaseBnb, actualReleaseBnb, slotPayoutNgn, actualReleaseBnb, nowIso, task.id),
    db
      .prepare(
        `UPDATE task_budgets
         SET remaining_budget_bnb = ROUND(MAX(0, remaining_budget_bnb - ?), 8),
             spent_budget_bnb = ROUND(spent_budget_bnb + ?, 8),
             remaining_budget_ngn = ROUND(MAX(0, remaining_budget_ngn - ?), 2),
             status = CASE WHEN ROUND(remaining_budget_bnb - ?, 8) <= 0.0000001 THEN 'depleted' ELSE 'funded' END,
             updated_at = ?
         WHERE task_id = ?`
      )
      .bind(actualReleaseBnb, actualReleaseBnb, slotPayoutNgn, actualReleaseBnb, nowIso, task.id),
    db
      .prepare(
        `UPDATE tasks
         SET completed_workers = completed_workers + 1,
             status = CASE WHEN completed_workers + 1 >= workers_required THEN 'completed' ELSE status END,
             updated_at = ?
         WHERE id = ?`
      )
      .bind(nowIso, task.id),
    db
      .prepare(
        `UPDATE users
         SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
             balance = ROUND(COALESCE(bnb_balance, balance, 0) + ?, 8),
             total_earned = ROUND(COALESCE(total_earned, 0) + ?, 8),
             pending_balance = ROUND(MAX(0, COALESCE(pending_balance, 0) - ?), 8),
             updated_at = ?
         WHERE id = ?`
      )
      .bind(actualReleaseBnb, actualReleaseBnb, actualReleaseBnb, netExpected, nowIso, sub.worker_id),
    db
      .prepare(
        `UPDATE earner_accounts
         SET total_earned_bnb = ROUND(COALESCE(total_earned_bnb, 0) + ?, 8),
             tasks_completed = COALESCE(tasks_completed, 0) + 1,
             updated_at = ?
         WHERE user_id = ?`
      )
      .bind(actualReleaseBnb, nowIso, sub.worker_id),
    db
      .prepare(
        `UPDATE users
         SET locked_budget_balance = ROUND(MAX(0, COALESCE(locked_budget_balance, 0) - ?), 8),
             updated_at = ?
         WHERE id = ?`
      )
      .bind(actualReleaseBnb, nowIso, task.creator_id),
    db
      .prepare(
        `INSERT INTO task_payments (
           id, task_id, submission_id, creator_id, worker_id, worker_email,
           reference, gross_bnb, commission_percent, commission_bnb, net_worker_bnb,
           gross_ngn, commission_ngn, net_worker_ngn, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, 0, ?, 'completed', ?)`
      )
      .bind(
        payId,
        task.id,
        sub.id,
        task.creator_id,
        sub.worker_id,
        sub.worker_email,
        reference,
        actualReleaseBnb,
        actualReleaseBnb,
        slotPayoutNgn,
        slotPayoutNgn,
        nowIso
      ),
    db
      .prepare(
        `INSERT INTO transactions (id, reference, user_id, email, amount, gross_amount, fee_amount, platform_fee, fee, net_amount, currency, payment_gateway, payment_method, description, status, transaction_type, created_at, completed_at, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, ?, 'BNB', 'task_escrow', 'task_payout', ?, 'completed', 'task_earning', ?, ?, ?)`
      )
      .bind(
        'tx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        reference,
        sub.worker_id,
        sub.worker_email,
        actualReleaseBnb,
        actualReleaseBnb,
        actualReleaseBnb,
        `Task Escrow Release "${task.title}" — ${actualReleaseBnb} BNB (₦${slotPayoutNgn.toLocaleString()}) credited from 70% escrow pool`,
        nowIso,
        nowIso,
        nowIso
      ),
    db
      .prepare(
        `INSERT INTO wallet_transactions (id, user_id, reference, amount, gross_amount, fee_amount, platform_fee, net_amount, type, transaction_type, description, status, created_at, completed_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, ?, 'task_earning', 'task_earning', ?, 'Completed', ?, ?)`
      )
      .bind(
        'wtx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
        sub.worker_id,
        reference,
        actualReleaseBnb,
        actualReleaseBnb,
        actualReleaseBnb,
        `Task Approved: "${task.title}" — Released ${actualReleaseBnb} BNB (₦${slotPayoutNgn.toLocaleString()}) from escrow`,
        nowIso,
        nowIso
      ),
  ]);

  await db
    .prepare(`UPDATE task_evidence SET status = 'approved' WHERE submission_id = ?`)
    .bind(sub.id)
    .run()
    .catch(() => {});

  const receipt = await createPaymentReceipt(db, {
    userId: sub.worker_id,
    userEmail: sub.worker_email,
    transactionType: 'task_earning',
    reference,
    paymentMethod: 'task_escrow',
    grossAmount: actualReleaseBnb,
    commissionAmount: 0,
    netAmount: actualReleaseBnb,
    ngnAmount: slotPayoutNgn,
    description: `Approved Task Payout from Escrow: "${task.title}" (30% developer commission settled at task funding)`,
  });

  await Promise.all([syncUserWallet(db, sub.worker_id), syncUserWallet(db, task.creator_id)]);

  await createNotification(
    db,
    sub.worker_id,
    'Task Approved & Credited',
    `"${task.title}" approved! ${actualReleaseBnb} BNB (≈ ₦${slotPayoutNgn.toLocaleString()}) released from escrow to your wallet.`,
    'task'
  );

  await writeAuditLog(db, {
    actorUserId: params.reviewerId,
    actorEmail: params.reviewerEmail,
    action: 'task_submission_approved',
    entityType: 'task_payment',
    entityId: payId,
    ipAddress: params.ipAddress,
    details: `Approved submission ${sub.id}: released ${actualReleaseBnb} BNB from 70% task escrow to ${sub.worker_email} (zero double commission)`,
  });

  const payment = await db.prepare('SELECT * FROM task_payments WHERE id = ?').bind(payId).first();
  return { success: true, status: 200, payment, receipt };
}

export async function handleReviewTaskSubmission(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureCryptoTaskSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const submissionId = String(body.submissionId || body.id || '').trim();
    const rawDecision = String(body.decision || body.status || 'approve').trim().toLowerCase();
    const decision: 'approve' | 'reject' | 'request_proof' =
      rawDecision === 'request_proof' || rawDecision === 'resubmit_requested'
        ? 'request_proof'
        : rawDecision === 'reject' || rawDecision === 'rejected'
          ? 'reject'
          : 'approve';
    const reviewNote = String(body.reviewNote || body.note || '').trim();

    if (!submissionId) return jsonRes({ success: false, error: 'submissionId is required.' }, 400);

    // Check task fee_model so crypto tasks use exact bigint 30%/70% per-approval split
    // while legacy BSC tasks preserve zero-double-fee escrow payout.
    const subRow: any = await db
      .prepare('SELECT task_id FROM task_submissions WHERE id = ?')
      .bind(submissionId)
      .first()
      .catch(() => null);
    const taskRow: any = subRow
      ? await db.prepare('SELECT fee_model, creator_id, title FROM tasks WHERE id = ?').bind(subRow.task_id).first().catch(() => null)
      : null;

    if (taskRow?.fee_model === 'per_approval_30pct' || decision === 'request_proof') {
      const result = await processCryptoSubmissionDecision(db, resolved, {
        submissionId,
        decision,
        reviewerId: auth.user.uid,
        reviewerEmail: auth.user.email,
        isAdmin: isAdminEmail(auth.user.email, resolved),
        reviewNote,
        ipAddress: getClientIp(request),
        autoDispatchPayout: body.autoDispatchPayout !== false,
      });
      return jsonRes(result, result.status);
    }

    const result = await processSubmissionDecision(db, {
      submissionId,
      decision: decision === 'reject' ? 'reject' : 'approve',
      reviewerId: auth.user.uid,
      reviewerEmail: auth.user.email,
      isAdmin: isAdminEmail(auth.user.email, resolved),
      reviewNote,
      ipAddress: getClientIp(request),
    });

    return jsonRes(result, result.status);
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Submission review failed.' }, 500);
  }
}
