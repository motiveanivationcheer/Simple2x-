// Multichain Cryptocurrency Task Escrow, Proof Versioning, 30% Developer Fee Split,
// Earner Crypto Wallets & Verified On-Chain Payout Engine for SIMPLE 2X.
//
// SECURITY & HONESTY RULES:
// - Uses exact bigint arithmetic for ALL token amounts (never floating point drift).
// - Preserves the existing 30% developer fee charged ONCE per approved task reward.
// - Never exposes private keys or seed phrases; creator funds via wallet signature.
// - Unfunded tasks are NEVER activated or shown in Available Tasks.
// - Never fabricates balances, txHashes, or marks payouts confirmed without on-chain receipt verification.
// - Prevents duplicate submissions, duplicate fees, duplicate txHashes, and duplicate payouts via UNIQUE constraints.

import { encodeFunctionData, parseUnits } from 'viem';
import { verifyFirebaseToken, requireAdmin, isAdminEmail } from './auth';
import { resolveServerEnv, ensureUserRecord, createNotification } from '../lib/database';
import { ensureCryptoTaskSchema, recordTaskNotification } from '../lib/cryptoTaskSchema';
import {
  ALL_SUPPORTED_NETWORKS,
  MULTICHAIN_NETWORKS,
  TESTNET_NETWORKS,
  NATIVE_TOKEN_ADDRESS,
  getExplorerTxUrl,
  getNetworkByChainId,
  isValidAddressForNetwork,
  type MultichainNetwork,
} from '../lib/chains';
import { isValidEvmAddress, isValidTxHash } from '../lib/bnb';
import {
  buildEvmFeeTransferTx,
  computeExactFeeSplit,
  getTreasuryConfigForNetwork,
  verifyFeeTransferOnChain,
} from './treasuryService';
import { multichainRpcCall } from './multichainService';
import {
  getThirdwebConfigStatus,
  getThirdwebTransactionStatus,
  submitThirdwebServerTransaction,
  verifyThirdwebAuthAndWallets,
} from './thirdwebService';
import { PLATFORM_FEE_PERCENT } from './fees';
import { checkRateLimit, getClientIp } from './rateLimit';
import { buildSignedImageUrl } from './mediaToken';
import { writeAuditLog } from './commissionService';
import { formatBigIntUnits } from '../utils/format';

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

function privateAdminJsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function isSafeProofOrAssetUrl(url?: string | null): boolean {
  if (!url) return true;
  const s = String(url).trim();
  if (!s) return true;
  const lower = s.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('javascript:')) return false;
  return s.startsWith('https://') || s.startsWith('/api/image/');
}

function safeBigInt(val: any): bigint {
  try {
    const s = String(val ?? '0').trim();
    if (!s || !/^-?\d+$/.test(s)) return 0n;
    return BigInt(s);
  } catch {
    return 0n;
  }
}

function normalizeTokenAddress(raw: string | undefined | null): string {
  const s = String(raw || '').trim();
  if (!s || s.toLowerCase() === NATIVE_TOKEN_ADDRESS) return NATIVE_TOKEN_ADDRESS;
  return s.toLowerCase();
}

function buildTokenTransferCalldata(params: {
  tokenAddress: string;
  to: string;
  amountWei: bigint;
}): { to: string; data: string; value: string } {
  const tok = normalizeTokenAddress(params.tokenAddress);
  if (tok === NATIVE_TOKEN_ADDRESS) {
    return {
      to: params.to,
      data: '0x',
      value: params.amountWei.toString(),
    };
  }
  const data = encodeFunctionData({
    abi: [
      {
        name: 'transfer',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
          { name: 'recipient', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ name: '', type: 'bool' }],
      },
    ],
    functionName: 'transfer',
    args: [params.to as `0x${string}`, params.amountWei],
  });
  return {
    to: tok,
    data,
    value: '0',
  };
}

function getPreferredTestnetTokens(net: MultichainNetwork) {
  const native = {
    address: NATIVE_TOKEN_ADDRESS,
    symbol: net.nativeCurrency.symbol,
    name: net.nativeCurrency.name,
    decimals: net.nativeCurrency.decimals,
    isNative: true,
  };
  const extras = (net.popularTokens || []).map((t) => ({
    address: t.isNative ? NATIVE_TOKEN_ADDRESS : t.address,
    symbol: t.symbol,
    name: t.name,
    decimals: t.decimals,
    isNative: Boolean(t.isNative),
  }));
  const seen = new Set<string>();
  const out: typeof extras = [];
  for (const t of [native, ...extras]) {
    const key = t.address.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out;
}

async function authUser(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
}

async function isTxHashAlreadyUsed(db: any, txHash: string): Promise<boolean> {
  const lower = txHash.toLowerCase();
  const checks = await Promise.all([
    db.prepare('SELECT id FROM tasks WHERE LOWER(funding_tx_hash) = ? LIMIT 1').bind(lower).first().catch(() => null),
    db.prepare('SELECT id FROM task_escrow WHERE LOWER(funding_tx_hash) = ? LIMIT 1').bind(lower).first().catch(() => null),
    db.prepare('SELECT id FROM deposits WHERE LOWER(tx_hash) = ? LIMIT 1').bind(lower).first().catch(() => null),
    db.prepare('SELECT id FROM transactions WHERE LOWER(tx_hash) = ? LIMIT 1').bind(lower).first().catch(() => null),
    db.prepare('SELECT id FROM crypto_payouts WHERE LOWER(tx_hash) = ? LIMIT 1').bind(lower).first().catch(() => null),
    db.prepare('SELECT id FROM developer_fees WHERE LOWER(tx_hash) = ? LIMIT 1').bind(lower).first().catch(() => null),
  ]);
  return checks.some(Boolean);
}

/**
 * GET /api/tasks/crypto/options
 * Returns supported EVM networks (mainnets + testnets), tokens, public receiving addresses,
 * and current 30% developer fee percentage. Never returns secrets.
 */
export async function handleCryptoTaskOptions(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (db) await ensureCryptoTaskSchema(db);

    const evmNetworks = [...TESTNET_NETWORKS, ...MULTICHAIN_NETWORKS].filter((n) => n.family === 'evm');
    const networkOptions = await Promise.all(
      evmNetworks.map(async (net) => {
        const treasury = db
          ? await getTreasuryConfigForNetwork(db, net, resolved).catch(() => null)
          : null;
        return {
          id: net.id,
          chainId: net.chainId,
          chainIdHex: net.chainIdHex,
          name: net.name,
          shortName: net.shortName,
          isTestnet: net.isTestnet,
          nativeCurrency: net.nativeCurrency,
          explorerUrl: net.explorerUrl,
          tokenStandard: net.tokenStandard,
          escrowReceivingAddress: treasury?.walletAddress || resolved.DEVELOPER_TREASURY_ADDRESS || null,
          treasuryConfigured: Boolean(treasury?.walletAddress || (!net.isTestnet && resolved.DEVELOPER_TREASURY_ADDRESS)),
          tokens: getPreferredTestnetTokens(net),
        };
      })
    );

    const twConfig = getThirdwebConfigStatus(resolved);
    return jsonRes({
      success: true,
      feePercent: PLATFORM_FEE_PERCENT,
      networks: networkOptions,
      thirdwebAutoPayoutReady: twConfig.secretKeyConfigured,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load crypto task options.' }, 500);
  }
}

/**
 * POST /api/tasks/crypto/create
 * Creates a multichain crypto task with exact bigint reward math (30% developer fee / 70% earner net).
 * Starts as `unfunded` unless a valid on-chain funding txHash is provided and verified immediately.
 */
export async function handleCreateCryptoTask(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`crypto_task_create:${auth.user.uid}:${getClientIp(request)}`, 12, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureCryptoTaskSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const user: any = await db.prepare('SELECT * FROM users WHERE id = ?').bind(auth.user.uid).first();
    const isAdmin = isAdminEmail(auth.user.email, resolved);
    if (!user) return jsonRes({ success: false, error: 'User profile not found.' }, 404);
    if (user.account_status === 'suspended' || user.status === 'suspended') {
      return jsonRes({ success: false, error: 'Suspended accounts cannot create tasks.' }, 403);
    }
    if (!isAdmin && user.role !== 'employer') {
      return jsonRes({ success: false, error: 'Employer/Worker-Creator account required to create tasks.' }, 403);
    }

    const body: any = await request.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();
    const category = String(body.category || 'Web3 & On-Chain').trim();
    const instructions = String(body.instructions || '').trim();
    const evidenceReq = String(body.evidenceRequirements || body.evidence_requirements || '').trim();
    const taskImageUrl = body.taskImageUrl ? String(body.taskImageUrl).trim() : '';
    const taskImagePublicId = body.taskImagePublicId ? String(body.taskImagePublicId).trim() : '';
    const instructionsFileUrl = body.instructionsFileUrl ? String(body.instructionsFileUrl).trim() : '';
    const instructionsPublicId = body.instructionsPublicId ? String(body.instructionsPublicId).trim() : '';
    const referenceImageUrl = body.referenceImageUrl ? String(body.referenceImageUrl).trim() : '';
    const referenceImagePublicId = body.referenceImagePublicId ? String(body.referenceImagePublicId).trim() : '';
    const supportingDocUrl = body.supportingDocUrl ? String(body.supportingDocUrl).trim() : '';
    const supportingDocPublicId = body.supportingDocPublicId ? String(body.supportingDocPublicId).trim() : '';
    const supportingDocFormat = body.supportingDocFormat ? String(body.supportingDocFormat).trim().toLowerCase().slice(0, 12) : '';
    const deadline = String(body.deadline || '').trim();
    const workersRequired = Math.floor(Number(body.workersRequired ?? body.slots ?? 0));
    const grossRewardStr = String(body.rewardAmount ?? body.grossRewardPerSlot ?? '').trim();
    const creatorWalletAddress = String(body.creatorWalletAddress || '').trim();
    const txHash = String(body.txHash || '').trim();

    if (title.length < 4 || title.length > 140) {
      return jsonRes({ success: false, error: 'Task title must be 4–140 characters.' }, 400);
    }
    if (description.length < 10) {
      return jsonRes({ success: false, error: 'Task description must be at least 10 characters.' }, 400);
    }
    if (instructions.length < 8) {
      return jsonRes({ success: false, error: 'Provide clear task instructions.' }, 400);
    }
    if (evidenceReq.length < 4) {
      return jsonRes({ success: false, error: 'Specify proof submission requirements.' }, 400);
    }
    if (!Number.isInteger(workersRequired) || workersRequired < 1 || workersRequired > 10000) {
      return jsonRes({ success: false, error: 'Available task slots must be between 1 and 10,000.' }, 400);
    }
    if (
      !isSafeProofOrAssetUrl(taskImageUrl) ||
      !isSafeProofOrAssetUrl(instructionsFileUrl) ||
      !isSafeProofOrAssetUrl(referenceImageUrl) ||
      !isSafeProofOrAssetUrl(supportingDocUrl)
    ) {
      return jsonRes({ success: false, error: 'Task asset and document URLs must be HTTPS or platform uploads.' }, 400);
    }

    const network = getNetworkByChainId(body.chainId);
    if (!network || network.family !== 'evm') {
      return jsonRes({ success: false, error: 'Select a supported EVM blockchain network.' }, 400);
    }

    const tokenAddress = normalizeTokenAddress(body.tokenAddress);
    const tokenSymbol = String(body.tokenSymbol || network.nativeCurrency.symbol).trim().toUpperCase().slice(0, 16);
    const tokenDecimals = Math.min(Math.max(Math.floor(Number(body.tokenDecimals ?? network.nativeCurrency.decimals)), 0), 36);

    if (tokenAddress !== NATIVE_TOKEN_ADDRESS && !isValidEvmAddress(tokenAddress)) {
      return jsonRes({ success: false, error: 'Invalid ERC-20/BEP-20 token contract address.' }, 400);
    }
    if (!/^\d+(\.\d+)?$/.test(grossRewardStr)) {
      return jsonRes({ success: false, error: 'Enter a valid positive cryptocurrency reward amount per slot.' }, 400);
    }

    let grossSlotWei: bigint;
    try {
      grossSlotWei = parseUnits(grossRewardStr, tokenDecimals);
    } catch {
      return jsonRes({ success: false, error: `Reward amount exceeds ${tokenDecimals} decimals for ${tokenSymbol}.` }, 400);
    }
    if (grossSlotWei <= 0n) {
      return jsonRes({ success: false, error: 'Task reward per slot must be greater than zero.' }, 400);
    }

    // Exact bigint 30% developer fee / 70% earner net per slot
    const slotSplit = computeExactFeeSplit({
      grossAmountWei: grossSlotWei,
      tokenDecimals,
      feePercent: PLATFORM_FEE_PERCENT,
    });
    const totalBudgetWei = grossSlotWei * BigInt(workersRequired);
    const totalBudgetCrypto = formatBigIntUnits(totalBudgetWei, tokenDecimals, Math.min(tokenDecimals, 8));

    // Resolve receiving treasury / escrow address for the chosen network
    const treasuryCfg = await getTreasuryConfigForNetwork(db, network, resolved);
    const escrowReceivingAddress =
      treasuryCfg.walletAddress || (!network.isTestnet ? resolved.DEVELOPER_TREASURY_ADDRESS : '') || '';

    if (!escrowReceivingAddress || !isValidEvmAddress(escrowReceivingAddress)) {
      return jsonRes(
        {
          success: false,
          error: `No developer treasury / escrow receiving address is configured for ${network.name}. Configure it in Admin → Multichain & API → Developer Treasury Receiving Wallets first.`,
        },
        503
      );
    }

    if (creatorWalletAddress && !isValidEvmAddress(creatorWalletAddress)) {
      return jsonRes({ success: false, error: 'Invalid creator wallet address.' }, 400);
    }

    const nowIso = new Date().toISOString();
    const taskId = 'tsk_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const rewardId = 'trw_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const escrowId = 'esc_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const fundingRef = `CTSK-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;

    // Verify immediately if txHash was supplied with creation
    let isFunded = false;
    let verifiedTxHash: string | null = null;
    if (txHash) {
      if (!isValidTxHash(txHash)) {
        return jsonRes({ success: false, error: 'Invalid funding transaction hash (must be 0x + 64 hex chars).' }, 400);
      }
      if (await isTxHashAlreadyUsed(db, txHash)) {
        return jsonRes({ success: false, error: 'This transaction hash has already been used.' }, 409);
      }
      const ver = await verifyFeeTransferOnChain({
        network,
        feeTxHash: txHash,
        expectedRecipient: escrowReceivingAddress,
        expectedTokenAddress: tokenAddress,
        expectedFeeWei: totalBudgetWei,
        rpcCall: multichainRpcCall,
        env: resolved,
      });
      if (ver.status !== 'confirmed') {
        return jsonRes(
          {
            success: false,
            error: ver.note || 'On-chain funding transaction could not be verified. Task was NOT activated.',
          },
          400
        );
      }
      isFunded = true;
      verifiedTxHash = txHash.toLowerCase();
    }

    const fundingStatus = isFunded ? 'funded' : 'unfunded';
    const taskStatus = isFunded ? 'active' : 'unfunded';
    const numericBnbFallback = tokenSymbol === 'BNB' ? Number(slotSplit.netAmountIn) || 0 : 0;
    const numericGrossBnb = tokenSymbol === 'BNB' ? Number(totalBudgetCrypto) || 0 : 0;

    await db.batch([
      db
        .prepare(
          `INSERT INTO tasks (
             id, creator_id, creator_email, creator_name, title, description, category,
             instructions, instructions_file_url, evidence_requirements, task_image_url,
             workers_required, completed_workers, reward_ngn, reward_bnb,
             total_budget_ngn, total_budget_bnb, escrow_budget_bnb, commission_bnb,
             net_worker_reward_bnb, net_worker_reward_ngn, currency, deadline,
             funding_method, funding_tx_hash, funding_reference,
             chain_id, network_key, network_name, token_address, token_symbol, token_decimals,
             is_testnet, gross_reward_per_slot, fee_per_slot, net_reward_per_slot,
             total_budget_crypto, remaining_budget_crypto, fee_percent, funding_status,
             escrow_receiving_address, creator_wallet_address, fee_model,
             task_image_public_id, instructions_public_id,
             reference_image_url, reference_image_public_id,
             supporting_doc_url, supporting_doc_public_id, supporting_doc_format,
             status, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, ?, 0, ?, 0, ?, ?, 'crypto_onchain', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'per_approval_30pct', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          taskId,
          user.id,
          user.email,
          user.business_name || user.full_name || user.name || 'Task Creator',
          title,
          description,
          category,
          instructions,
          instructionsFileUrl || null,
          evidenceReq,
          taskImageUrl || null,
          workersRequired,
          numericBnbFallback,
          numericGrossBnb,
          numericGrossBnb,
          numericBnbFallback,
          tokenSymbol,
          deadline || null,
          verifiedTxHash,
          fundingRef,
          network.chainId,
          network.id,
          network.name,
          tokenAddress,
          tokenSymbol,
          tokenDecimals,
          network.isTestnet ? 1 : 0,
          slotSplit.grossAmountIn,
          slotSplit.feeAmount,
          slotSplit.netAmountIn,
          totalBudgetCrypto,
          isFunded ? totalBudgetCrypto : '0',
          PLATFORM_FEE_PERCENT,
          fundingStatus,
          escrowReceivingAddress,
          creatorWalletAddress || null,
          taskImagePublicId || null,
          instructionsPublicId || null,
          referenceImageUrl || null,
          referenceImagePublicId || null,
          supportingDocUrl || null,
          supportingDocPublicId || null,
          supportingDocFormat || null,
          taskStatus,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO task_rewards (
             id, task_id, chain_id, network_key, network_name, token_address, token_symbol,
             token_decimals, is_testnet, gross_reward_per_slot, gross_reward_per_slot_wei,
             fee_percent, fee_per_slot, fee_per_slot_wei, net_reward_per_slot, net_reward_per_slot_wei,
             slots_total, total_budget_crypto, total_budget_wei, treasury_address, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          rewardId,
          taskId,
          network.chainId,
          network.id,
          network.name,
          tokenAddress,
          tokenSymbol,
          tokenDecimals,
          network.isTestnet ? 1 : 0,
          slotSplit.grossAmountIn,
          slotSplit.grossAmountInWei.toString(),
          PLATFORM_FEE_PERCENT,
          slotSplit.feeAmount,
          slotSplit.feeAmountWei.toString(),
          slotSplit.netAmountIn,
          slotSplit.netAmountInWei.toString(),
          workersRequired,
          totalBudgetCrypto,
          totalBudgetWei.toString(),
          escrowReceivingAddress,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT INTO task_escrow (
             id, task_id, employer_id, gross_funded_bnb, commission_bnb, escrow_total_bnb,
             remaining_escrow_bnb, released_escrow_bnb, refunded_escrow_bnb,
             funding_reference, funding_tx_hash, status,
             chain_id, network_key, token_address, token_symbol, token_decimals, is_testnet,
             total_budget_crypto, total_budget_wei, remaining_budget_crypto, remaining_budget_wei,
             released_budget_crypto, released_budget_wei, escrow_address, creator_wallet_address,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, 0, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0', '0', ?, ?, ?, ?)`
        )
        .bind(
          escrowId,
          taskId,
          user.id,
          numericGrossBnb,
          numericGrossBnb,
          isFunded ? numericGrossBnb : 0,
          fundingRef,
          verifiedTxHash,
          fundingStatus,
          network.chainId,
          network.id,
          tokenAddress,
          tokenSymbol,
          tokenDecimals,
          network.isTestnet ? 1 : 0,
          totalBudgetCrypto,
          totalBudgetWei.toString(),
          isFunded ? totalBudgetCrypto : '0',
          isFunded ? totalBudgetWei.toString() : '0',
          escrowReceivingAddress,
          creatorWalletAddress || null,
          nowIso,
          nowIso
        ),
    ]);

    if (creatorWalletAddress) {
      await db
        .prepare(
          `INSERT INTO worker_wallets (id, user_id, chain_id, network_key, wallet_address, total_funded_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, chain_id, wallet_address) DO UPDATE SET
             total_funded_count = worker_wallets.total_funded_count + ?,
             updated_at = excluded.updated_at`
        )
        .bind(
          `ww_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          user.id,
          network.chainId,
          network.id,
          creatorWalletAddress.toLowerCase(),
          isFunded ? 1 : 0,
          nowIso,
          nowIso,
          isFunded ? 1 : 0
        )
        .run()
        .catch(() => {});
    }

    // Link pre-uploaded Cloudinary assets to the newly created taskId for the creator
    const creatorPublicIds = [
      taskImagePublicId,
      instructionsPublicId,
      referenceImagePublicId,
      supportingDocPublicId,
    ].filter(Boolean);
    for (const pid of creatorPublicIds) {
      await db
        .prepare('UPDATE cloudinary_images SET related_id = ? WHERE public_id = ? AND user_id = ?')
        .bind(taskId, pid, user.id)
        .run()
        .catch(() => {});
      await db
        .prepare('UPDATE screenshot_submissions SET task_id = ? WHERE public_id = ? AND user_id = ?')
        .bind(taskId, pid, user.id)
        .run()
        .catch(() => {});
    }

    if (isFunded && verifiedTxHash) {
      await writeAuditLog(db, {
        actorUserId: user.id,
        actorEmail: user.email,
        action: 'crypto_task_funded_onchain',
        entityType: 'task',
        entityId: taskId,
        txHash: verifiedTxHash,
        ipAddress: getClientIp(request),
        details: `Funded ${totalBudgetCrypto} ${tokenSymbol} on ${network.name} (${workersRequired} slots × ${slotSplit.grossAmountIn} ${tokenSymbol}, 30% fee per approval)`,
      });
    }

    const fundingTx = buildEvmFeeTransferTx({
      chainId: network.chainId,
      tokenAddress,
      developerWallet: escrowReceivingAddress,
      feeAmountWei: totalBudgetWei,
    });

    const createdTask = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
    return jsonRes({
      success: true,
      funded: isFunded,
      task: createdTask,
      fundingInstructions: {
        taskId,
        chainId: network.chainId,
        networkName: network.name,
        isTestnet: network.isTestnet,
        tokenAddress,
        tokenSymbol,
        tokenDecimals,
        escrowReceivingAddress,
        totalBudgetCrypto,
        totalBudgetWei: totalBudgetWei.toString(),
        grossPerSlot: slotSplit.grossAmountIn,
        feePercent: PLATFORM_FEE_PERCENT,
        feePerSlot: slotSplit.feeAmount,
        netPerSlot: slotSplit.netAmountIn,
        tx: fundingTx,
      },
      explorerUrl: verifiedTxHash ? getExplorerTxUrl(network, verifiedTxHash) : null,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to create crypto task.' }, 500);
  }
}

/**
 * POST /api/tasks/crypto/fund
 * Verifies real on-chain funding transaction for an existing unfunded crypto task
 * and activates its slots ONLY after blockchain receipt verification passes.
 */
export async function handleFundCryptoTask(request: Request, env: any): Promise<Response> {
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
    const taskId = String(body.taskId || '').trim();
    const txHash = String(body.txHash || '').trim();
    const creatorWalletAddress = String(body.creatorWalletAddress || '').trim();

    if (!taskId || !isValidTxHash(txHash)) {
      return jsonRes({ success: false, error: 'Valid taskId and funding txHash (0x...) are required.' }, 400);
    }

    const task: any = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
    if (!task) return jsonRes({ success: false, error: 'Task not found.' }, 404);

    const isAdmin = isAdminEmail(auth.user.email, resolved);
    if (!isAdmin && task.creator_id !== auth.user.uid) {
      return jsonRes({ success: false, error: 'Only the task creator or Admin can verify funding for this task.' }, 403);
    }
    if (task.funding_status === 'funded') {
      return jsonRes({ success: false, error: 'This task is already funded and active.' }, 409);
    }
    if (await isTxHashAlreadyUsed(db, txHash)) {
      return jsonRes({ success: false, error: 'This transaction hash has already been used.' }, 409);
    }

    const rewardRow: any = await db.prepare('SELECT * FROM task_rewards WHERE task_id = ?').bind(taskId).first();
    if (!rewardRow) return jsonRes({ success: false, error: 'Task reward configuration missing.' }, 400);

    const network = getNetworkByChainId(rewardRow.chain_id);
    if (!network) return jsonRes({ success: false, error: 'Unsupported network on task.' }, 400);

    const expectedRecipient = String(task.escrow_receiving_address || rewardRow.treasury_address || '').trim();
    if (!isValidEvmAddress(expectedRecipient)) {
      return jsonRes({ success: false, error: 'Task escrow receiving address is missing.' }, 400);
    }

    const expectedWei = safeBigInt(rewardRow.total_budget_wei);
    const ver = await verifyFeeTransferOnChain({
      network,
      feeTxHash: txHash,
      expectedRecipient,
      expectedTokenAddress: rewardRow.token_address,
      expectedFeeWei: expectedWei,
      rpcCall: multichainRpcCall,
      env: resolved,
    });

    if (ver.status !== 'confirmed') {
      return jsonRes(
        {
          success: false,
          error: ver.note || 'On-chain funding transaction could not be verified yet.',
        },
        400
      );
    }

    const lowerHash = txHash.toLowerCase();
    const nowIso = new Date().toISOString();

    await db.batch([
      db
        .prepare(
          `UPDATE tasks
           SET funding_status = 'funded',
               status = 'active',
               funding_tx_hash = ?,
               creator_wallet_address = COALESCE(NULLIF(?, ''), creator_wallet_address),
               remaining_budget_crypto = ?,
               updated_at = ?
           WHERE id = ? AND funding_status != 'funded'`
        )
        .bind(lowerHash, creatorWalletAddress, rewardRow.total_budget_crypto, nowIso, taskId),
      db
        .prepare(
          `UPDATE task_escrow
           SET status = 'funded',
               funding_tx_hash = ?,
               creator_wallet_address = COALESCE(NULLIF(?, ''), creator_wallet_address),
               remaining_budget_crypto = ?,
               remaining_budget_wei = ?,
               updated_at = ?
           WHERE task_id = ?`
        )
        .bind(lowerHash, creatorWalletAddress, rewardRow.total_budget_crypto, rewardRow.total_budget_wei, nowIso, taskId),
    ]);

    if (creatorWalletAddress && isValidEvmAddress(creatorWalletAddress)) {
      await db
        .prepare(
          `INSERT INTO worker_wallets (id, user_id, chain_id, network_key, wallet_address, total_funded_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 1, ?, ?)
           ON CONFLICT(user_id, chain_id, wallet_address) DO UPDATE SET
             total_funded_count = worker_wallets.total_funded_count + 1,
             updated_at = excluded.updated_at`
        )
        .bind(
          `ww_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          auth.user.uid,
          network.chainId,
          network.id,
          creatorWalletAddress.toLowerCase(),
          nowIso,
          nowIso
        )
        .run()
        .catch(() => {});
    }

    await recordTaskNotification(db, {
      userId: task.creator_id,
      taskId,
      type: 'task_funded',
      title: 'Task Funded & Live',
      message: `"${task.title}" verified on ${network.name} (${rewardRow.total_budget_crypto} ${rewardRow.token_symbol}). Slots are now open for earners.`,
    });

    await writeAuditLog(db, {
      actorUserId: auth.user.uid,
      actorEmail: auth.user.email,
      action: 'crypto_task_funded_verified',
      entityType: 'task',
      entityId: taskId,
      txHash: lowerHash,
      ipAddress: getClientIp(request),
      details: `Verified ${rewardRow.total_budget_crypto} ${rewardRow.token_symbol} funding on ${network.name}`,
    });

    return jsonRes({
      success: true,
      funded: true,
      taskId,
      txHash: lowerHash,
      explorerUrl: getExplorerTxUrl(network, lowerHash),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Task funding verification failed.' }, 500);
  }
}

/**
 * Credits exact bigint amount to earner_wallets for (user, chain_id, token_address).
 */
async function creditEarnerWallet(
  db: any,
  params: {
    userId: string;
    network: MultichainNetwork;
    tokenAddress: string;
    tokenSymbol: string;
    tokenDecimals: number;
    payoutAddress?: string | null;
    addWei: bigint;
  }
): Promise<void> {
  const tokAddr = normalizeTokenAddress(params.tokenAddress);
  const existing: any = await db
    .prepare('SELECT * FROM earner_wallets WHERE user_id = ? AND chain_id = ? AND token_address = ?')
    .bind(params.userId, params.network.chainId, tokAddr)
    .first()
    .catch(() => null);

  const nowIso = new Date().toISOString();
  if (!existing) {
    const formatted = formatBigIntUnits(params.addWei, params.tokenDecimals, Math.min(params.tokenDecimals, 8));
    await db
      .prepare(
        `INSERT INTO earner_wallets (
           id, user_id, chain_id, network_key, network_name, token_address, token_symbol,
           token_decimals, is_testnet, payout_address,
           available_balance, available_balance_wei,
           pending_balance, pending_balance_wei,
           withdrawn_balance, withdrawn_balance_wei,
           total_earned, total_earned_wei, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0', '0', '0', '0', ?, ?, ?, ?)`
      )
      .bind(
        `ew_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        params.userId,
        params.network.chainId,
        params.network.id,
        params.network.name,
        tokAddr,
        params.tokenSymbol,
        params.tokenDecimals,
        params.network.isTestnet ? 1 : 0,
        params.payoutAddress || null,
        formatted,
        params.addWei.toString(),
        formatted,
        params.addWei.toString(),
        nowIso,
        nowIso
      )
      .run();
    return;
  }

  const nextAvailWei = safeBigInt(existing.available_balance_wei) + params.addWei;
  const nextEarnedWei = safeBigInt(existing.total_earned_wei) + params.addWei;
  const nextAvailStr = formatBigIntUnits(nextAvailWei, params.tokenDecimals, Math.min(params.tokenDecimals, 8));
  const nextEarnedStr = formatBigIntUnits(nextEarnedWei, params.tokenDecimals, Math.min(params.tokenDecimals, 8));

  await db
    .prepare(
      `UPDATE earner_wallets
       SET available_balance = ?,
           available_balance_wei = ?,
           total_earned = ?,
           total_earned_wei = ?,
           payout_address = COALESCE(NULLIF(?, ''), payout_address),
           updated_at = ?
       WHERE id = ?`
    )
    .bind(
      nextAvailStr,
      nextAvailWei.toString(),
      nextEarnedStr,
      nextEarnedWei.toString(),
      params.payoutAddress || '',
      nowIso,
      existing.id
    )
    .run();
}

/**
 * Processes a crypto-task submission decision (`approve`, `reject`, or `request_proof`).
 * Applies the 30% developer fee ONCE per approved submission for `fee_model = 'per_approval_30pct'`.
 * Never marks a task completed without approval. Never double-charges fees.
 */
export async function processCryptoSubmissionDecision(
  db: any,
  env: any,
  params: {
    submissionId: string;
    decision: 'approve' | 'reject' | 'request_proof';
    reviewerId: string;
    reviewerEmail: string;
    isAdmin: boolean;
    reviewNote?: string;
    ipAddress?: string;
    autoDispatchPayout?: boolean;
  }
): Promise<{
  success: boolean;
  status: number;
  error?: string;
  payout?: any;
  developerFee?: any;
}> {
  await ensureCryptoTaskSchema(db);
  const resolved = resolveServerEnv(env);

  const sub: any = await db
    .prepare('SELECT * FROM task_submissions WHERE id = ?')
    .bind(params.submissionId)
    .first()
    .catch(() => null);
  if (!sub) return { success: false, status: 404, error: 'Submission not found.' };

  const task: any = await db.prepare('SELECT * FROM tasks WHERE id = ?').bind(sub.task_id).first().catch(() => null);
  if (!task) return { success: false, status: 404, error: 'Associated task not found.' };

  if (!params.isAdmin && task.creator_id !== params.reviewerId) {
    return { success: false, status: 403, error: 'Only the task creator or Admin can review this submission.' };
  }

  const nowIso = new Date().toISOString();

  if (params.decision === 'request_proof') {
    if (!['pending', 'resubmit_requested'].includes(sub.status)) {
      return { success: false, status: 409, error: `Cannot request another proof when submission is ${sub.status}.` };
    }
    const cleanNote = String(params.reviewNote || '').trim();
    if (cleanNote.length < 3) {
      return { success: false, status: 400, error: 'Explain what additional proof is needed (minimum 3 characters).' };
    }
    const upd = await db
      .prepare(
        `UPDATE task_submissions
         SET status = 'resubmit_requested',
             review_note = ?,
             reviewer_id = ?,
             reviewed_at = ?
         WHERE id = ? AND status IN ('pending', 'resubmit_requested')`
      )
      .bind(cleanNote, params.reviewerId, nowIso, sub.id)
      .run();
    if (Number(upd?.meta?.changes ?? 0) !== 1) {
      return { success: false, status: 409, error: 'Submission state changed concurrently.' };
    }
    await db
      .prepare(`UPDATE task_proofs SET status = 'resubmit_requested' WHERE submission_id = ? AND status = 'submitted'`)
      .bind(sub.id)
      .run()
      .catch(() => {});

    await recordTaskNotification(db, {
      userId: sub.worker_id,
      taskId: task.id,
      submissionId: sub.id,
      type: 'proof_requested',
      title: 'Additional Proof Requested',
      message: `The creator of "${task.title}" requested another proof: ${cleanNote}`,
    });
    await createNotification(
      db,
      sub.worker_id,
      'Additional Proof Requested',
      `"${task.title}": ${cleanNote}`,
      'task'
    );
    return { success: true, status: 200 };
  }

  if (params.decision === 'reject') {
    if (sub.status !== 'pending' && sub.status !== 'resubmit_requested') {
      return { success: false, status: 409, error: `Submission is already ${sub.status}.` };
    }
    const cleanReason = String(params.reviewNote || '').trim();
    if (cleanReason.length < 3) {
      return { success: false, status: 400, error: 'A clear rejection explanation (minimum 3 characters) is required.' };
    }
    const upd = await db
      .prepare(
        `UPDATE task_submissions
         SET status = 'rejected',
             review_note = ?,
             reviewer_id = ?,
             reviewed_at = ?
         WHERE id = ? AND status IN ('pending', 'resubmit_requested')`
      )
      .bind(cleanReason, params.reviewerId, nowIso, sub.id)
      .run();
    if (Number(upd?.meta?.changes ?? 0) !== 1) {
      return { success: false, status: 409, error: 'Submission already processed.' };
    }
    await db
      .prepare(`UPDATE task_proofs SET status = 'rejected' WHERE submission_id = ?`)
      .bind(sub.id)
      .run()
      .catch(() => {});
    await db
      .prepare(`UPDATE task_evidence SET status = 'rejected' WHERE submission_id = ?`)
      .bind(sub.id)
      .run()
      .catch(() => {});

    await recordTaskNotification(db, {
      userId: sub.worker_id,
      taskId: task.id,
      submissionId: sub.id,
      type: 'submission_rejected',
      title: 'Task Submission Rejected',
      message: `Your submission for "${task.title}" was rejected: ${cleanReason}`,
    });
    await createNotification(db, sub.worker_id, 'Task Submission Rejected', `"${task.title}": ${cleanReason}`, 'task');
    await writeAuditLog(db, {
      actorUserId: params.reviewerId,
      actorEmail: params.reviewerEmail,
      action: 'crypto_submission_rejected',
      entityType: 'task_submission',
      entityId: sub.id,
      ipAddress: params.ipAddress,
      details: `Rejected submission ${sub.id} on "${task.title}": ${cleanReason}`,
    });
    return { success: true, status: 200 };
  }

  // APPROVE — Verify escrow funding, enforce exact bigint 30% / 70% split ONCE
  if (sub.status !== 'pending') {
    return { success: false, status: 409, error: `Submission is already ${sub.status}.` };
  }
  if (task.funding_status !== 'funded') {
    return { success: false, status: 400, error: 'Unfunded task cannot approve or issue withdrawable rewards.' };
  }

  // Prevent duplicate payout
  const existingPayout = await db
    .prepare("SELECT id FROM crypto_payouts WHERE submission_id = ? AND payout_type = 'task_reward' LIMIT 1")
    .bind(sub.id)
    .first()
    .catch(() => null);
  if (existingPayout) {
    return { success: false, status: 409, error: 'Duplicate payout blocked: this submission already has a payout record.' };
  }

  const rewardRow: any = await db.prepare('SELECT * FROM task_rewards WHERE task_id = ?').bind(task.id).first();
  const escrowRow: any = await db.prepare('SELECT * FROM task_escrow WHERE task_id = ?').bind(task.id).first();
  if (!rewardRow || !escrowRow) {
    return { success: false, status: 400, error: 'Task escrow/reward record is missing.' };
  }

  const network = getNetworkByChainId(rewardRow.chain_id);
  if (!network) return { success: false, status: 400, error: 'Unsupported network.' };

  const grossSlotWei = safeBigInt(rewardRow.gross_reward_per_slot_wei);
  const remainingWei = safeBigInt(escrowRow.remaining_budget_wei);
  if (remainingWei < grossSlotWei || grossSlotWei <= 0n) {
    return { success: false, status: 400, error: 'Remaining task escrow is insufficient to pay this submission.' };
  }

  // Exact bigint 30% developer fee / 70% earner net (computed server-side!)
  const split = computeExactFeeSplit({
    grossAmountWei: grossSlotWei,
    tokenDecimals: Number(rewardRow.token_decimals || 18),
    feePercent: Number(rewardRow.fee_percent ?? PLATFORM_FEE_PERCENT),
  });

  const treasuryCfg = await getTreasuryConfigForNetwork(db, network, resolved);
  const treasuryAddress =
    String(task.escrow_receiving_address || rewardRow.treasury_address || treasuryCfg.walletAddress || '').trim() || null;

  // Atomic state transition on submission
  const updSub = await db
    .prepare(
      `UPDATE task_submissions
       SET status = 'approved',
           review_note = ?,
           reviewer_id = ?,
           reviewed_at = ?,
           gross_reward_crypto = ?,
           fee_crypto = ?,
           net_reward_crypto = ?,
           payout_status = 'pending_payout'
       WHERE id = ? AND status = 'pending'`
    )
    .bind(
      String(params.reviewNote || 'Approved by Task Creator').trim(),
      params.reviewerId,
      nowIso,
      split.grossAmountIn,
      split.feeAmount,
      split.netAmountIn,
      sub.id
    )
    .run();
  if (Number(updSub?.meta?.changes ?? 0) !== 1) {
    return { success: false, status: 409, error: 'Submission was already processed concurrently.' };
  }

  const nextRemainingWei = remainingWei - grossSlotWei;
  const nextReleasedWei = safeBigInt(escrowRow.released_budget_wei) + grossSlotWei;
  const nextRemainingStr = formatBigIntUnits(nextRemainingWei, rewardRow.token_decimals, Math.min(rewardRow.token_decimals, 8));
  const nextReleasedStr = formatBigIntUnits(nextReleasedWei, rewardRow.token_decimals, Math.min(rewardRow.token_decimals, 8));

  const feeId = `dfee_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const payId = `tpay_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const payoutId = `cpay_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const reference = `CTSKPAY-${Date.now()}-${crypto.randomUUID().slice(0, 5).toUpperCase()}`;

  await db.batch([
    db
      .prepare(
        `UPDATE task_escrow
         SET remaining_budget_wei = ?,
             remaining_budget_crypto = ?,
             released_budget_wei = ?,
             released_budget_crypto = ?,
             status = ?,
             updated_at = ?
         WHERE task_id = ?`
      )
      .bind(
        nextRemainingWei.toString(),
        nextRemainingStr,
        nextReleasedWei.toString(),
        nextReleasedStr,
        nextRemainingWei <= 0n ? 'depleted' : 'funded',
        nowIso,
        task.id
      ),
    db
      .prepare(
        `UPDATE tasks
         SET completed_workers = completed_workers + 1,
             remaining_budget_crypto = ?,
             funding_status = CASE WHEN completed_workers + 1 >= workers_required THEN 'depleted' ELSE funding_status END,
             status = CASE WHEN completed_workers + 1 >= workers_required THEN 'completed' ELSE status END,
             updated_at = ?
         WHERE id = ?`
      )
      .bind(nextRemainingStr, nowIso, task.id),
    db
      .prepare(
        `INSERT OR IGNORE INTO developer_fees (
           id, source_type, source_id, task_id, submission_id,
           chain_id, network_key, network_name, token_address, token_symbol, token_decimals, is_testnet,
           gross_amount, fee_percent, fee_amount, fee_amount_wei, net_amount,
           treasury_address, payer_user_id, payer_wallet_address, tx_hash, status, note, created_at
         ) VALUES (?, 'task_submission', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified_escrow', ?, ?)`
      )
      .bind(
        feeId,
        sub.id,
        task.id,
        sub.id,
        network.chainId,
        network.id,
        network.name,
        rewardRow.token_address,
        rewardRow.token_symbol,
        rewardRow.token_decimals,
        network.isTestnet ? 1 : 0,
        split.grossAmountIn,
        Number(rewardRow.fee_percent ?? PLATFORM_FEE_PERCENT),
        split.feeAmount,
        split.feeAmountWei.toString(),
        split.netAmountIn,
        treasuryAddress,
        task.creator_id,
        task.creator_wallet_address || null,
        task.funding_tx_hash || null,
        `30% developer fee retained from pre-funded task escrow on approval of "${task.title}"`,
        nowIso
      ),
    db
      .prepare(
        `INSERT INTO task_payments (
           id, task_id, submission_id, creator_id, worker_id, worker_email,
           reference, gross_bnb, commission_percent, commission_bnb, net_worker_bnb,
           gross_ngn, commission_ngn, net_worker_ngn, status,
           chain_id, network_key, token_address, token_symbol, token_decimals, is_testnet,
           gross_amount_crypto, fee_amount_crypto, net_amount_crypto, fee_recipient_address, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'approved_pending_payout', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        payId,
        task.id,
        sub.id,
        task.creator_id,
        sub.worker_id,
        sub.worker_email || '',
        reference,
        rewardRow.token_symbol === 'BNB' ? Number(split.grossAmountIn) || 0 : 0,
        Number(rewardRow.fee_percent ?? PLATFORM_FEE_PERCENT),
        rewardRow.token_symbol === 'BNB' ? Number(split.feeAmount) || 0 : 0,
        rewardRow.token_symbol === 'BNB' ? Number(split.netAmountIn) || 0 : 0,
        network.chainId,
        network.id,
        rewardRow.token_address,
        rewardRow.token_symbol,
        rewardRow.token_decimals,
        network.isTestnet ? 1 : 0,
        split.grossAmountIn,
        split.feeAmount,
        split.netAmountIn,
        treasuryAddress,
        nowIso
      ),
    db
      .prepare(
        `INSERT INTO crypto_payouts (
           id, payout_type, task_id, submission_id, user_id, user_email,
           chain_id, network_key, network_name, token_address, token_symbol, token_decimals, is_testnet,
           recipient_address, gross_amount, fee_amount, net_amount, net_amount_wei,
           fee_recipient_address, payout_provider, status, created_at, updated_at
         ) VALUES (?, 'task_reward', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_settlement', 'pending_payout', ?, ?)`
      )
      .bind(
        payoutId,
        task.id,
        sub.id,
        sub.worker_id,
        sub.worker_email || '',
        network.chainId,
        network.id,
        network.name,
        rewardRow.token_address,
        rewardRow.token_symbol,
        rewardRow.token_decimals,
        network.isTestnet ? 1 : 0,
        sub.earner_wallet_address || null,
        split.grossAmountIn,
        split.feeAmount,
        split.netAmountIn,
        split.netAmountInWei.toString(),
        treasuryAddress,
        nowIso,
        nowIso
      ),
  ]);

  await db
    .prepare(`UPDATE task_proofs SET status = 'approved' WHERE submission_id = ?`)
    .bind(sub.id)
    .run()
    .catch(() => {});
  await db
    .prepare(`UPDATE task_evidence SET status = 'approved' WHERE submission_id = ?`)
    .bind(sub.id)
    .run()
    .catch(() => {});

  // Credit approved 70% net reward into earner_wallets (exact bigint)
  await creditEarnerWallet(db, {
    userId: sub.worker_id,
    network,
    tokenAddress: rewardRow.token_address,
    tokenSymbol: rewardRow.token_symbol,
    tokenDecimals: Number(rewardRow.token_decimals || 18),
    payoutAddress: sub.earner_wallet_address || null,
    addWei: split.netAmountInWei,
  });

  // Optionally dispatch authorized payout via thirdweb server Project Wallet if configured & earner has valid address
  let thirdwebDispatched = false;
  let thirdwebTxId: string | null = null;
  if (params.autoDispatchPayout !== false && sub.earner_wallet_address && isValidEvmAddress(sub.earner_wallet_address) && resolved.THIRDWEB_SECRET_KEY) {
    try {
      const authCheck = await verifyThirdwebAuthAndWallets(resolved);
      const serverWallet = authCheck.projectWallets.find((w) => w.type !== 'configured_env');
      if (authCheck.authenticated && serverWallet) {
        const call = buildTokenTransferCalldata({
          tokenAddress: rewardRow.token_address,
          to: sub.earner_wallet_address,
          amountWei: split.netAmountInWei,
        });
        const submitRes = await submitThirdwebServerTransaction(
          {
            chainId: network.chainId,
            from: serverWallet.address,
            transactions: [call],
            authorized: true,
            idempotencyKey: `task-payout-${sub.id}`,
          },
          resolved
        );
        if (submitRes.ok && submitRes.transactionIds[0]) {
          thirdwebDispatched = true;
          thirdwebTxId = submitRes.transactionIds[0];
          await db
            .prepare(
              `UPDATE crypto_payouts
               SET status = 'submitted',
                   payout_provider = 'thirdweb_project_wallet',
                   thirdweb_tx_id = ?,
                   submitted_at = ?,
                   updated_at = ?
               WHERE id = ?`
            )
            .bind(thirdwebTxId, nowIso, nowIso, payoutId)
            .run();
          await db
            .prepare(`UPDATE task_submissions SET payout_status = 'processing' WHERE id = ?`)
            .bind(sub.id)
            .run();
        }
      }
    } catch {
      // Leave honestly in pending_payout state — never simulate confirmation!
    }
  }

  await recordTaskNotification(db, {
    userId: sub.worker_id,
    taskId: task.id,
    submissionId: sub.id,
    type: 'submission_approved',
    title: 'Task Approved — Crypto Reward Credited',
    message: `"${task.title}" approved! Gross: ${split.grossAmountIn} ${rewardRow.token_symbol} · 30% Fee: ${split.feeAmount} ${rewardRow.token_symbol} · Your 70% Net: ${split.netAmountIn} ${rewardRow.token_symbol}.${thirdwebDispatched ? ' Payout broadcast via server wallet (awaiting on-chain confirmation).' : ' Ready to withdraw to your connected wallet.'}`,
  });

  await createNotification(
    db,
    sub.worker_id,
    'Task Approved — Crypto Credited',
    `"${task.title}" approved! ${split.netAmountIn} ${rewardRow.token_symbol} (70% net) credited to your Crypto Earnings.`,
    'task'
  );

  await writeAuditLog(db, {
    actorUserId: params.reviewerId,
    actorEmail: params.reviewerEmail,
    action: 'crypto_submission_approved',
    entityType: 'crypto_payout',
    entityId: payoutId,
    ipAddress: params.ipAddress,
    details: `Approved ${sub.id}: gross=${split.grossAmountIn} ${rewardRow.token_symbol}, 30% fee=${split.feeAmount}, net=${split.netAmountIn}, thirdwebDispatched=${thirdwebDispatched}`,
  });

  const payoutRow = await db.prepare('SELECT * FROM crypto_payouts WHERE id = ?').bind(payoutId).first();
  const feeRow = await db.prepare('SELECT * FROM developer_fees WHERE source_type = ? AND source_id = ?').bind('task_submission', sub.id).first();

  return {
    success: true,
    status: 200,
    payout: payoutRow,
    developerFee: feeRow,
  };
}

/**
 * POST /api/tasks/crypto/withdraw
 * Withdraws approved earner_wallets balance to the earner's connected EVM wallet address.
 * Atomic bigint debit from available → pending prevents double withdrawals.
 */
export async function handleCryptoWithdrawalRequest(request: Request, env: any): Promise<Response> {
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
    const chainId = Number(body.chainId);
    const tokenAddress = normalizeTokenAddress(body.tokenAddress);
    const recipientAddress = String(body.recipientAddress || '').trim();
    const amountStr = String(body.amount || '').trim();

    const network = getNetworkByChainId(chainId);
    if (!network || network.family !== 'evm') {
      return jsonRes({ success: false, error: 'Valid EVM network chainId is required.' }, 400);
    }
    if (!isValidAddressForNetwork(recipientAddress, network)) {
      return jsonRes({ success: false, error: `Enter a valid ${network.name} receiving wallet address (0x...).` }, 400);
    }

    const walletRow: any = await db
      .prepare('SELECT * FROM earner_wallets WHERE user_id = ? AND chain_id = ? AND token_address = ?')
      .bind(auth.user.uid, network.chainId, tokenAddress)
      .first();
    if (!walletRow) {
      return jsonRes({ success: false, error: `No approved ${network.name} balance found for this token.` }, 404);
    }

    const decimals = Number(walletRow.token_decimals || 18);
    let requestWei: bigint;
    try {
      requestWei = parseUnits(amountStr, decimals);
    } catch {
      return jsonRes({ success: false, error: 'Invalid withdrawal amount format.' }, 400);
    }
    if (requestWei <= 0n) {
      return jsonRes({ success: false, error: 'Withdrawal amount must be greater than zero.' }, 400);
    }

    const availWei = safeBigInt(walletRow.available_balance_wei);
    if (requestWei > availWei) {
      return jsonRes(
        {
          success: false,
          error: `Insufficient approved balance (${walletRow.available_balance} ${walletRow.token_symbol} available).`,
        },
        400
      );
    }

    // Atomic optimistic lock preventing concurrent double-withdrawals
    const nextAvailWei = availWei - requestWei;
    const nextPendWei = safeBigInt(walletRow.pending_balance_wei) + requestWei;
    const nextAvailStr = formatBigIntUnits(nextAvailWei, decimals, Math.min(decimals, 8));
    const nextPendStr = formatBigIntUnits(nextPendWei, decimals, Math.min(decimals, 8));
    const requestStr = formatBigIntUnits(requestWei, decimals, Math.min(decimals, 8));
    const nowIso = new Date().toISOString();

    const upd = await db
      .prepare(
        `UPDATE earner_wallets
         SET available_balance = ?,
             available_balance_wei = ?,
             pending_balance = ?,
             pending_balance_wei = ?,
             payout_address = ?,
             updated_at = ?
         WHERE id = ? AND available_balance_wei = ?`
      )
      .bind(
        nextAvailStr,
        nextAvailWei.toString(),
        nextPendStr,
        nextPendWei.toString(),
        recipientAddress.toLowerCase(),
        nowIso,
        walletRow.id,
        walletRow.available_balance_wei
      )
      .run();

    if (Number(upd?.meta?.changes ?? 0) !== 1) {
      return jsonRes({ success: false, error: 'Balance changed concurrently. Please retry.' }, 409);
    }

    // NOTE: 30% developer fee was ALREADY deducted on task approval — NO double fee on withdrawal!
    const payoutId = `cpay_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    await db
      .prepare(
        `INSERT INTO crypto_payouts (
           id, payout_type, user_id, user_email,
           chain_id, network_key, network_name, token_address, token_symbol, token_decimals, is_testnet,
           recipient_address, gross_amount, fee_amount, net_amount, net_amount_wei,
           payout_provider, status, created_at, updated_at
         ) VALUES (?, 'withdrawal', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0', ?, ?, 'pending_settlement', 'pending_payout', ?, ?)`
      )
      .bind(
        payoutId,
        auth.user.uid,
        auth.user.email || '',
        network.chainId,
        network.id,
        network.name,
        tokenAddress,
        walletRow.token_symbol,
        decimals,
        network.isTestnet ? 1 : 0,
        recipientAddress.toLowerCase(),
        requestStr,
        requestStr,
        requestWei.toString(),
        nowIso,
        nowIso
      )
      .run();

    // Auto-dispatch via thirdweb server Project Wallet if configured & verified
    let status = 'pending_payout';
    let thirdwebTxId: string | null = null;
    if (resolved.THIRDWEB_SECRET_KEY) {
      try {
        const authCheck = await verifyThirdwebAuthAndWallets(resolved);
        const serverWallet = authCheck.projectWallets.find((w) => w.type !== 'configured_env');
        if (authCheck.authenticated && serverWallet) {
          const call = buildTokenTransferCalldata({
            tokenAddress,
            to: recipientAddress,
            amountWei: requestWei,
          });
          const submitRes = await submitThirdwebServerTransaction(
            {
              chainId: network.chainId,
              from: serverWallet.address,
              transactions: [call],
              authorized: true,
              idempotencyKey: `earner-withdraw-${payoutId}`,
            },
            resolved
          );
          if (submitRes.ok && submitRes.transactionIds[0]) {
            status = 'submitted';
            thirdwebTxId = submitRes.transactionIds[0];
            await db
              .prepare(
                `UPDATE crypto_payouts
                 SET status = 'submitted',
                     payout_provider = 'thirdweb_project_wallet',
                     thirdweb_tx_id = ?,
                     submitted_at = ?,
                     updated_at = ?
                 WHERE id = ?`
              )
              .bind(thirdwebTxId, nowIso, nowIso, payoutId)
              .run();
          }
        }
      } catch {
        // Stay pending_payout honestly for authorized on-chain settlement
      }
    }

    await recordTaskNotification(db, {
      userId: auth.user.uid,
      type: 'withdrawal_requested',
      title: 'Crypto Withdrawal Requested',
      message: `${requestStr} ${walletRow.token_symbol} on ${network.name} requested to ${recipientAddress.slice(0, 8)}...${recipientAddress.slice(-6)}. Status: ${status}.`,
    });

    const payout = await db.prepare('SELECT * FROM crypto_payouts WHERE id = ?').bind(payoutId).first();
    return jsonRes({
      success: true,
      payout,
      status,
      thirdwebTxId,
      message:
        status === 'submitted'
          ? 'Withdrawal broadcast via Project Wallet. It will be marked Paid after on-chain confirmation.'
          : 'Withdrawal request queued for authorized on-chain payout confirmation.',
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Crypto withdrawal request failed.' }, 500);
  }
}

/**
 * POST /api/tasks/crypto/verify-payout
 * Verifies real on-chain confirmation of a crypto_payouts record (via thirdweb status API
 * or supplied/stored tx_hash) BEFORE marking confirmed and updating earner_wallets.
 */
export async function handleVerifyCryptoPayout(request: Request, env: any): Promise<Response> {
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
    const payoutId = String(body.payoutId || '').trim();
    const suppliedTxHash = String(body.txHash || '').trim();
    if (!payoutId) return jsonRes({ success: false, error: 'payoutId is required.' }, 400);

    const payout: any = await db.prepare('SELECT * FROM crypto_payouts WHERE id = ?').bind(payoutId).first();
    if (!payout) return jsonRes({ success: false, error: 'Payout record not found.' }, 404);

    const isAdmin = isAdminEmail(auth.user.email, resolved);
    if (!isAdmin && payout.user_id !== auth.user.uid) {
      return jsonRes({ success: false, error: 'Not authorized to verify this payout.' }, 403);
    }
    if (payout.status === 'confirmed') {
      return jsonRes({ success: true, confirmed: true, payout });
    }

    const network = getNetworkByChainId(payout.chain_id);
    if (!network) return jsonRes({ success: false, error: 'Unsupported network.' }, 400);

    let txHashToCheck = suppliedTxHash || String(payout.tx_hash || '').trim();

    // Check thirdweb transaction status first if applicable
    if (!txHashToCheck && payout.thirdweb_tx_id) {
      const twRes = await getThirdwebTransactionStatus(payout.thirdweb_tx_id, resolved);
      if (twRes.ok && twRes.transactionHash) {
        txHashToCheck = twRes.transactionHash;
      } else if (twRes.ok && twRes.status && ['errored', 'cancelled'].includes(twRes.status.toLowerCase())) {
        await db
          .prepare("UPDATE crypto_payouts SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ?")
          .bind(`thirdweb status: ${twRes.status}`, new Date().toISOString(), payout.id)
          .run();
        return jsonRes({ success: false, confirmed: false, error: `Payout failed (${twRes.status}).` }, 400);
      } else {
        return jsonRes({
          success: true,
          confirmed: false,
          status: twRes.status || 'submitted',
          message: 'Transaction is still processing on thirdweb / blockchain.',
        });
      }
    }

    if (!txHashToCheck || !isValidTxHash(txHashToCheck)) {
      return jsonRes({ success: false, error: 'A valid payout transaction hash (0x...) is required for confirmation.' }, 400);
    }

    // Admin submitting settlement hash must not reuse an existing txHash
    const lowerHash = txHashToCheck.toLowerCase();
    if (suppliedTxHash && lowerHash !== String(payout.tx_hash || '').toLowerCase()) {
      const dup = await db
        .prepare('SELECT id FROM crypto_payouts WHERE LOWER(tx_hash) = ? AND id != ? LIMIT 1')
        .bind(lowerHash, payout.id)
        .first()
        .catch(() => null);
      if (dup) {
        return jsonRes({ success: false, error: 'Transaction hash is already assigned to another payout.' }, 409);
      }
    }

    if (!payout.recipient_address || !isValidEvmAddress(payout.recipient_address)) {
      return jsonRes({ success: false, error: 'Payout recipient wallet address is missing.' }, 400);
    }

    const ver = await verifyFeeTransferOnChain({
      network,
      feeTxHash: lowerHash,
      expectedRecipient: payout.recipient_address,
      expectedTokenAddress: payout.token_address,
      expectedFeeWei: safeBigInt(payout.net_amount_wei),
      rpcCall: multichainRpcCall,
      env: resolved,
    });

    if (ver.status !== 'confirmed') {
      return jsonRes(
        {
          success: false,
          confirmed: false,
          error: ver.note || 'On-chain payout confirmation failed or pending.',
        },
        400
      );
    }

    const nowIso = new Date().toISOString();
    const updPayout = await db
      .prepare(
        `UPDATE crypto_payouts
         SET status = 'confirmed',
             tx_hash = ?,
             confirmations = ?,
             confirmed_at = ?,
             updated_at = ?
         WHERE id = ? AND status != 'confirmed'`
      )
      .bind(lowerHash, 1, nowIso, nowIso, payout.id)
      .run();

    if (Number(updPayout?.meta?.changes ?? 0) === 1) {
      // Update earner_wallets balances
      const walletRow: any = await db
        .prepare('SELECT * FROM earner_wallets WHERE user_id = ? AND chain_id = ? AND token_address = ?')
        .bind(payout.user_id, payout.chain_id, payout.token_address)
        .first()
        .catch(() => null);

      if (walletRow) {
        const netWei = safeBigInt(payout.net_amount_wei);
        const dec = Number(walletRow.token_decimals || 18);
        const nextWithdrawnWei = safeBigInt(walletRow.withdrawn_balance_wei) + netWei;
        const curPendWei = safeBigInt(walletRow.pending_balance_wei);
        const curAvailWei = safeBigInt(walletRow.available_balance_wei);

        const nextPendWei = payout.payout_type === 'withdrawal' ? (curPendWei >= netWei ? curPendWei - netWei : 0n) : curPendWei;
        const nextAvailWei =
          payout.payout_type === 'task_reward' ? (curAvailWei >= netWei ? curAvailWei - netWei : 0n) : curAvailWei;

        await db
          .prepare(
            `UPDATE earner_wallets
             SET available_balance = ?,
                 available_balance_wei = ?,
                 pending_balance = ?,
                 pending_balance_wei = ?,
                 withdrawn_balance = ?,
                 withdrawn_balance_wei = ?,
                 updated_at = ?
             WHERE id = ?`
          )
          .bind(
            formatBigIntUnits(nextAvailWei, dec, Math.min(dec, 8)),
            nextAvailWei.toString(),
            formatBigIntUnits(nextPendWei, dec, Math.min(dec, 8)),
            nextPendWei.toString(),
            formatBigIntUnits(nextWithdrawnWei, dec, Math.min(dec, 8)),
            nextWithdrawnWei.toString(),
            nowIso,
            walletRow.id
          )
          .run();
      }

      if (payout.submission_id) {
        await db
          .prepare("UPDATE task_submissions SET payout_status = 'paid', payout_tx_hash = ? WHERE id = ?")
          .bind(lowerHash, payout.submission_id)
          .run()
          .catch(() => {});
        await db
          .prepare("UPDATE task_payments SET status = 'completed', payout_tx_hash = ? WHERE submission_id = ?")
          .bind(lowerHash, payout.submission_id)
          .run()
          .catch(() => {});
      }

      await recordTaskNotification(db, {
        userId: payout.user_id,
        taskId: payout.task_id,
        submissionId: payout.submission_id,
        type: 'payout_confirmed',
        title: 'Crypto Payout Confirmed On-Chain',
        message: `${payout.net_amount} ${payout.token_symbol} sent to ${payout.recipient_address.slice(0, 8)}...${payout.recipient_address.slice(-6)} and confirmed on ${network.name}.`,
      });
      await createNotification(
        db,
        payout.user_id,
        'Crypto Payout Confirmed',
        `${payout.net_amount} ${payout.token_symbol} confirmed on ${network.name}.`,
        'withdrawal'
      );
    }

    const updated = await db.prepare('SELECT * FROM crypto_payouts WHERE id = ?').bind(payout.id).first();
    return jsonRes({
      success: true,
      confirmed: true,
      payout: updated,
      explorerUrl: getExplorerTxUrl(network, lowerHash),
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Payout verification failed.' }, 500);
  }
}

/**
 * GET /api/tasks/crypto/dashboard
 * Returns earner_wallets, worker_wallets, crypto_payouts, developer_fees (creator view scoped),
 * and task_notifications for the signed-in user.
 */
export async function handleCryptoTaskDashboard(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authUser(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureCryptoTaskSchema(db);
    const uid = auth.user.uid;

    const [earnerWalletsRes, workerWalletsRes, payoutsRes, notifRes, proofsRes] = await Promise.all([
      db.prepare('SELECT * FROM earner_wallets WHERE user_id = ? ORDER BY updated_at DESC').bind(uid).all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM worker_wallets WHERE user_id = ? ORDER BY updated_at DESC').bind(uid).all().catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT cp.*, t.title AS task_title
           FROM crypto_payouts cp
           LEFT JOIN tasks t ON t.id = cp.task_id
           WHERE cp.user_id = ?
           ORDER BY cp.created_at DESC
           LIMIT 100`
        )
        .bind(uid)
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare('SELECT * FROM task_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60')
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
           LIMIT 300`
        )
        .bind(uid, uid)
        .all()
        .catch(() => ({ results: [] })),
    ]);

    const proofsWithSignedUrls = await Promise.all(
      (proofsRes?.results || []).map(async (p: any) => ({
        ...p,
        view_url: p.proof_url
          ? (await buildSignedImageUrl(db, resolved, p.proof_url, uid, 7200)) || p.proof_url
          : null,
      }))
    );

    const payoutsWithLinks = (payoutsRes?.results || []).map((cp: any) => {
      const net = getNetworkByChainId(cp.chain_id);
      return {
        ...cp,
        explorer_url: net && cp.tx_hash ? getExplorerTxUrl(net, cp.tx_hash) : null,
        fee_explorer_url: net && cp.fee_tx_hash ? getExplorerTxUrl(net, cp.fee_tx_hash) : null,
      };
    });

    return jsonRes({
      success: true,
      earnerWallets: earnerWalletsRes?.results || [],
      workerWallets: workerWalletsRes?.results || [],
      payouts: payoutsWithLinks,
      notifications: notifRes?.results || [],
      proofs: proofsWithSignedUrls,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load crypto task dashboard.' }, 500);
  }
}

/**
 * GET /api/admin/crypto-tasks
 * Strictly admin-authenticated monitoring endpoint (NO wildcard CORS).
 */
export async function handleAdminCryptoTasksOverview(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return privateAdminJsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const admin = await requireAdmin(authHeader, resolved, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
      env: resolved,
    });
    if (!admin.success || !admin.user) {
      return privateAdminJsonRes({ success: false, error: admin.error || 'Admin access required.' }, admin.status);
    }

    await ensureCryptoTaskSchema(db);
    const [tasksRes, subsRes, proofsRes, feesRes, payoutsRes, walletsRes] = await Promise.all([
      db.prepare('SELECT * FROM tasks ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT s.*, t.title AS task_title, t.creator_email
           FROM task_submissions s
           LEFT JOIN tasks t ON t.id = s.task_id
           ORDER BY COALESCE(s.submitted_at, s.started_at) DESC
           LIMIT 250`
        )
        .all()
        .catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM task_proofs ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM developer_fees ORDER BY created_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT cp.*, t.title AS task_title
           FROM crypto_payouts cp
           LEFT JOIN tasks t ON t.id = cp.task_id
           ORDER BY cp.created_at DESC
           LIMIT 200`
        )
        .all()
        .catch(() => ({ results: [] })),
      db.prepare('SELECT * FROM earner_wallets ORDER BY updated_at DESC LIMIT 200').all().catch(() => ({ results: [] })),
    ]);

    const tasks = tasksRes?.results || [];
    const subs = subsRes?.results || [];
    const proofs = proofsRes?.results || [];
    const fees = feesRes?.results || [];
    const payouts = payoutsRes?.results || [];

    // Sign proof URLs for admin inspection
    const signedProofs = await Promise.all(
      proofs.map(async (p: any) => ({
        ...p,
        view_url: p.proof_url
          ? (await buildSignedImageUrl(db, resolved, p.proof_url, admin.user!.uid, 7200)) || p.proof_url
          : null,
      }))
    );

    const paidTotalsByToken: Record<string, { symbol: string; network: string; decimals: number; wei: bigint }> = {};
    for (const cp of payouts) {
      if (cp.status !== 'confirmed') continue;
      const key = `${cp.chain_id}:${cp.token_address}`;
      if (!paidTotalsByToken[key]) {
        paidTotalsByToken[key] = {
          symbol: cp.token_symbol,
          network: cp.network_name,
          decimals: Number(cp.token_decimals || 18),
          wei: 0n,
        };
      }
      paidTotalsByToken[key].wei += safeBigInt(cp.net_amount_wei);
    }

    const feeTotalsByToken: Record<string, { symbol: string; network: string; decimals: number; wei: bigint }> = {};
    for (const df of fees) {
      const key = `${df.chain_id}:${df.token_address}`;
      if (!feeTotalsByToken[key]) {
        feeTotalsByToken[key] = {
          symbol: df.token_symbol,
          network: df.network_name,
          decimals: Number(df.token_decimals || 18),
          wei: 0n,
        };
      }
      feeTotalsByToken[key].wei += safeBigInt(df.fee_amount_wei);
    }

    const payoutsWithLinks = payouts.map((cp: any) => {
      const net = getNetworkByChainId(cp.chain_id);
      return {
        ...cp,
        explorer_url: net && cp.tx_hash ? getExplorerTxUrl(net, cp.tx_hash) : null,
      };
    });

    return privateAdminJsonRes({
      success: true,
      feePercent: PLATFORM_FEE_PERCENT,
      summary: {
        tasksCreated: tasks.length,
        tasksFunded: tasks.filter((t: any) => t.funding_status === 'funded' || t.funding_status === 'depleted').length,
        activeTasks: tasks.filter((t: any) => t.status === 'active').length,
        unfundedTasks: tasks.filter((t: any) => t.funding_status === 'unfunded').length,
        uploadedProofs: proofs.length,
        pendingSubmissions: subs.filter((s: any) => s.status === 'pending').length,
        resubmitRequested: subs.filter((s: any) => s.status === 'resubmit_requested').length,
        approvedSubmissions: subs.filter((s: any) => s.status === 'approved').length,
        rejectedSubmissions: subs.filter((s: any) => s.status === 'rejected').length,
        pendingPayouts: payouts.filter((p: any) => p.status === 'pending_payout' || p.status === 'submitted').length,
        confirmedPayouts: payouts.filter((p: any) => p.status === 'confirmed').length,
        failedPayouts: payouts.filter((p: any) => p.status === 'failed').length,
        totalPaidByToken: Object.values(paidTotalsByToken).map((x) => ({
          symbol: x.symbol,
          network: x.network,
          amount: formatBigIntUnits(x.wei, x.decimals, Math.min(x.decimals, 8)),
        })),
        developerFeesByToken: Object.values(feeTotalsByToken).map((x) => ({
          symbol: x.symbol,
          network: x.network,
          amount: formatBigIntUnits(x.wei, x.decimals, Math.min(x.decimals, 8)),
        })),
      },
      tasks,
      submissions: subs,
      proofs: signedProofs,
      developerFees: fees,
      payouts: payoutsWithLinks,
      earnerWallets: walletsRes?.results || [],
    });
  } catch (err: any) {
    return privateAdminJsonRes({ success: false, error: err?.message || 'Failed to load admin crypto task overview.' }, 500);
  }
}
