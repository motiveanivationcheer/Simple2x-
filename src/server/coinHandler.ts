import { verifyFirebaseToken } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  getPlatformConfig,
  ensureUserRecord,
  syncUserWallet,
  recordSecurityLog,
  createNotification,
} from '../lib/database';
import {
  isValidEvmAddress,
  isValidTxHash,
  verifyBnbTransaction,
  introspectBep20Contract,
  estimateGasPriceGwei,
  roundBnb,
} from '../lib/bnb';
import { BEP20_ARTIFACTS, BEP20_SOLIDITY_SOURCE, type Bep20TokenType as Bep20TokenVariant } from '../lib/bep20Artifacts';
import { checkRateLimit, getClientIp } from './rateLimit';
import { calculateFeeBreakdown } from './fees';
import { recordDeveloperCommission, createPaymentReceipt, writeAuditLog } from './commissionService';
import { getLiveFxSnapshot } from '../lib/fx';

export const COIN_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...COIN_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function isSafeLogoUrl(url?: string | null): boolean {
  if (!url) return true;
  const trimmed = String(url).trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('data:') || trimmed.toLowerCase().startsWith('javascript:')) return false;
  return trimmed.startsWith('/api/image/') || trimmed.startsWith('https://');
}

export async function handleListCoins(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const [config, gas, coinsRes] = await Promise.all([
      getPlatformConfig(db, resolved),
      estimateGasPriceGwei(resolved.BNB_RPC_URL),
      db
        .prepare('SELECT * FROM coin_creations WHERE user_id = ? ORDER BY created_at DESC')
        .bind(auth.user.uid)
        .all()
        .catch(() => ({ results: [] })),
    ]);

    return jsonRes({
      success: true,
      coins: coinsRes?.results || [],
      coinCreationFeeBnb: config.coinCreationFeeBnb,
      receivingWallet: config.receivingWallet,
      gasEstimate: gas,
      soliditySource: BEP20_SOLIDITY_SOURCE,
      variants: {
        standard: { label: 'Standard BEP-20', bytecodeSize: BEP20_ARTIFACTS.standard.bytecode.length / 2 },
        mintable: { label: 'Mintable BEP-20', bytecodeSize: BEP20_ARTIFACTS.mintable.bytecode.length / 2 },
        burnable: { label: 'Burnable BEP-20', bytecodeSize: BEP20_ARTIFACTS.burnable.bytecode.length / 2 },
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load coin studio data.' }, 500);
  }
}

export async function handlePrepareCoin(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const rl = checkRateLimit(`coin_prep:${auth.user.uid}:${getClientIp(request)}`, 12, 60_000);
    if (!rl.allowed) {
      return jsonRes({ success: false, error: `Rate limit exceeded. Retry in ${rl.retryAfterSec}s.` }, 429);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const body: any = await request.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    const symbol = String(body.symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const description = String(body.description || '').trim();
    const logoUrl = body.logoUrl ? String(body.logoUrl).trim() : '';
    const totalSupplyRaw = String(body.totalSupply || '').trim();
    const decimals = Math.floor(Number(body.decimals ?? 18));
    const tokenType: Bep20TokenVariant =
      body.tokenType === 'mintable' || body.tokenType === 'burnable' ? body.tokenType : 'standard';
    const deployerAddress = String(body.deployerAddress || '').trim();
    const feeTxHash = body.feeTxHash ? String(body.feeTxHash).trim() : '';
    const payFeeFromBalance = Boolean(body.payFeeFromBalance);

    if (name.length < 2 || name.length > 48) {
      return jsonRes({ success: false, error: 'Token name must be 2–48 characters.' }, 400);
    }
    if (symbol.length < 2 || symbol.length > 12) {
      return jsonRes({ success: false, error: 'Token symbol must be 2–12 alphanumeric characters.' }, 400);
    }
    if (!/^\d+(\.\d+)?$/.test(totalSupplyRaw) || Number(totalSupplyRaw) <= 0 || Number(totalSupplyRaw) > 1e15) {
      return jsonRes({ success: false, error: 'Total supply must be a positive number up to 1,000,000,000,000,000.' }, 400);
    }
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) {
      return jsonRes({ success: false, error: 'Decimals must be between 0 and 18.' }, 400);
    }
    if (!isSafeLogoUrl(logoUrl)) {
      return jsonRes({ success: false, error: 'Invalid logo URL. Use the image uploader (/api/image/:id) or HTTPS URL.' }, 400);
    }
    if (deployerAddress && !isValidEvmAddress(deployerAddress)) {
      return jsonRes({ success: false, error: 'Connected deployer wallet address is invalid.' }, 400);
    }

    const [config, gas] = await Promise.all([
      getPlatformConfig(db, resolved),
      estimateGasPriceGwei(resolved.BNB_RPC_URL),
    ]);

    const feeBnb = roundBnb(config.coinCreationFeeBnb);
    let verifiedFeeTx: string | null = null;
    const nowIso = new Date().toISOString();

    if (feeBnb > 0) {
      if (payFeeFromBalance) {
        const debitRes = await db
          .prepare(
            `UPDATE users
             SET bnb_balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
                 balance = ROUND(COALESCE(bnb_balance, balance, 0) - ?, 8),
                 total_fees_paid = ROUND(COALESCE(total_fees_paid, 0) + ?, 8),
                 updated_at = ?
             WHERE id = ? AND COALESCE(bnb_balance, balance, 0) >= ?`
          )
          .bind(feeBnb, feeBnb, feeBnb, nowIso, auth.user.uid, feeBnb)
          .run();
        if (Number(debitRes?.meta?.changes ?? 0) !== 1) {
          return jsonRes({
            success: false,
            error: `Insufficient platform BNB balance to pay ${feeBnb} BNB creation fee.`,
          }, 400);
        }
        await syncUserWallet(db, auth.user.uid);
        verifiedFeeTx = `LEDGER_FEE_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`;
      } else if (isValidEvmAddress(config.receivingWallet)) {
        if (!isValidTxHash(feeTxHash)) {
          return jsonRes({
            success: false,
            error: `Platform creation fee (${feeBnb} BNB) transaction hash is required before contract deployment.`,
          }, 400);
        }
        const normFeeHash = feeTxHash.toLowerCase();
        const dup = await db
          .prepare('SELECT id FROM coin_creations WHERE LOWER(fee_tx_hash) = ?')
          .bind(normFeeHash)
          .first()
          .catch(() => null);
        if (dup) {
          return jsonRes({ success: false, error: 'Fee transaction hash has already been used.' }, 409);
        }

        const feeVer = await verifyBnbTransaction({
          rpcUrl: config.rpcUrl,
          txHash: normFeeHash,
          expectedChainId: config.chainId,
          expectedTo: config.receivingWallet,
          minValueBnb: feeBnb,
          requiredConfirmations: config.requiredConfirmations,
        });
        if (!feeVer.valid) {
          return jsonRes({ success: false, error: feeVer.error || 'Creation fee transaction verification failed.' }, 400);
        }
        verifiedFeeTx = normFeeHash;
      }
    }

    const coinId = 'coin_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12);
    const artifact = BEP20_ARTIFACTS[tokenType];

    await db
      .prepare(
        `INSERT INTO coin_creations (id, user_id, user_email, name, symbol, description, logo_url, total_supply, decimals, token_type, fee_tx_hash, fee_bnb, gas_estimate_bnb, deployer_address, approval_status, deploy_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'ready_to_deploy', ?)`
      )
      .bind(
        coinId,
        auth.user.uid,
        auth.user.email,
        name,
        symbol,
        description,
        logoUrl || null,
        totalSupplyRaw,
        decimals,
        tokenType,
        verifiedFeeTx,
        feeBnb,
        gas.deployEstimateBnb,
        deployerAddress ? deployerAddress.toLowerCase() : null,
        nowIso
      )
      .run();

    const breakdown = calculateFeeBreakdown(feeBnb, config.platformFeePercent);
    let bnbNgn = 0;
    try {
      const fx = await getLiveFxSnapshot(db);
      bnbNgn = fx.bnbNgn || 0;
    } catch {}
    const grossNgn = bnbNgn > 0 ? Math.round(breakdown.grossAmount * bnbNgn * 100) / 100 : 0;
    const commNgn = bnbNgn > 0 ? Math.round(breakdown.platformFee * bnbNgn * 100) / 100 : 0;
    const netNgn = bnbNgn > 0 ? Math.max(0, Math.round((grossNgn - commNgn) * 100) / 100) : 0;

    if (feeBnb > 0 && verifiedFeeTx) {
      const coinFeeRef = `COINFEE-${coinId}`;
      await db
        .prepare(
          `INSERT INTO transactions (id, reference, tx_hash, user_id, email, amount, gross_amount, fee_amount, platform_fee, fee, net_amount, currency, chain_id, payment_gateway, payment_method, description, status, transaction_type, created_at, completed_at, verified_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BNB', ?, 'bnb_chain', ?, ?, 'completed', 'coin_creation', ?, ?, ?)`
        )
        .bind(
          'tx_' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
          coinFeeRef,
          verifiedFeeTx,
          auth.user.uid,
          auth.user.email,
          breakdown.grossAmount,
          breakdown.grossAmount,
          breakdown.platformFee,
          breakdown.platformFee,
          breakdown.platformFee,
          breakdown.netAmount,
          config.chainId,
          payFeeFromBalance ? 'wallet_balance' : 'bnb_onchain',
          `BEP-20 Coin Studio fee for ${name} (${symbol}) — 30% Developer Commission: ${breakdown.platformFee} BNB, 70% Service Allocation: ${breakdown.netAmount} BNB`,
          nowIso,
          nowIso,
          nowIso
        )
        .run()
        .catch(() => {});

      await recordDeveloperCommission(db, {
        sourceType: 'coin_creation',
        sourceId: coinId,
        sourceReference: coinFeeRef,
        payerUserId: auth.user.uid,
        payerEmail: auth.user.email,
        grossBnb: breakdown.grossAmount,
        commissionPercent: breakdown.feePercent,
        commissionBnb: breakdown.platformFee,
        netBnb: breakdown.netAmount,
        grossNgn,
        commissionNgn: commNgn,
        netNgn,
        txHash: verifiedFeeTx,
        description: `30% Developer Commission on Coin Studio creation (${name} / ${symbol})`,
      });

      await createPaymentReceipt(db, {
        userId: auth.user.uid,
        userEmail: auth.user.email,
        transactionType: 'coin_creation',
        reference: coinFeeRef,
        txHash: verifiedFeeTx,
        paymentMethod: payFeeFromBalance ? 'wallet_balance' : 'bnb_smart_chain',
        grossAmount: breakdown.grossAmount,
        commissionAmount: breakdown.platformFee,
        netAmount: breakdown.netAmount,
        ngnAmount: grossNgn,
        description: `BEP-20 Coin Creation Fee for ${name} (${symbol})`,
      });

      await writeAuditLog(db, {
        actorUserId: auth.user.uid,
        actorEmail: auth.user.email,
        action: 'coin_creation_prepared',
        entityType: 'coin',
        entityId: coinId,
        ipAddress: getClientIp(request),
        txHash: verifiedFeeTx,
        details: `Prepared ${symbol} (${tokenType}): fee=${breakdown.grossAmount} BNB, devCommission=${breakdown.platformFee} BNB`,
      });
    }

    const coin = await db.prepare('SELECT * FROM coin_creations WHERE id = ?').bind(coinId).first();

    return jsonRes({
      success: true,
      coin,
      artifact: {
        contractName:
          tokenType === 'mintable'
            ? 'MintableBEP20'
            : tokenType === 'burnable'
            ? 'BurnableBEP20'
            : 'StandardBEP20',
        abi: artifact.abi,
        bytecode: artifact.bytecode,
        compilerVersion: 'solc 0.8.39+commit.ce47f2c8',
      },
      constructorArgs: {
        name,
        symbol,
        decimals,
        initialSupplyWhole: totalSupplyRaw,
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to prepare BEP-20 deployment.' }, 500);
  }
}

export async function handleVerifyCoinDeployment(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const auth = await verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
    });
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    const body: any = await request.json().catch(() => ({}));
    const coinId = String(body.coinId || '').trim();
    const deployTxHash = String(body.deployTxHash || body.txHash || '').trim();

    if (!coinId || !isValidTxHash(deployTxHash)) {
      return jsonRes({ success: false, error: 'Valid coinId and deployment txHash are required.' }, 400);
    }

    const coin: any = await db
      .prepare('SELECT * FROM coin_creations WHERE id = ? AND user_id = ?')
      .bind(coinId, auth.user.uid)
      .first();
    if (!coin) {
      return jsonRes({ success: false, error: 'Coin creation draft not found for your account.' }, 404);
    }

    const normHash = deployTxHash.toLowerCase();
    const dup = await db
      .prepare('SELECT id FROM coin_creations WHERE LOWER(deploy_tx_hash) = ? AND id != ?')
      .bind(normHash, coinId)
      .first()
      .catch(() => null);
    if (dup) {
      return jsonRes({ success: false, error: 'This deployment transaction hash is already registered.' }, 409);
    }

    const config = await getPlatformConfig(db, resolved);
    const ver = await verifyBnbTransaction({
      rpcUrl: config.rpcUrl,
      txHash: normHash,
      expectedChainId: config.chainId,
      requireContractCreation: true,
      requiredConfirmations: config.requiredConfirmations,
    });

    if (!ver.valid || !ver.contractAddress) {
      return jsonRes({
        success: false,
        error: ver.error || 'Could not confirm BEP-20 contract deployment on BNB Smart Chain Mainnet.',
      }, 400);
    }

    const contractInfo = await introspectBep20Contract(config.rpcUrl, ver.contractAddress);
    if (!contractInfo.exists) {
      return jsonRes({ success: false, error: 'Deployed contract bytecode could not be verified on-chain.' }, 400);
    }

    const nowIso = new Date().toISOString();
    const contractAddr = ver.contractAddress.toLowerCase();
    const tokenId = 'tok_user_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);

    await db.batch([
      db
        .prepare(
          `UPDATE coin_creations
           SET contract_address = ?,
               deploy_tx_hash = ?,
               deployer_address = ?,
               gas_estimate_bnb = ?,
               deploy_status = 'deployed',
               deployed_at = ?
           WHERE id = ?`
        )
        .bind(contractAddr, normHash, ver.from, ver.gasFeeBnb, nowIso, coinId),
      db
        .prepare(
          `INSERT OR IGNORE INTO tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_by_user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Community BEP-20', 0, 0, 0, 0, 0, 0, 0, 1, 'user_created', ?, ?, ?)`
        )
        .bind(
          tokenId,
          contractAddr,
          contractInfo.name || coin.name,
          contractInfo.symbol || coin.symbol,
          contractInfo.decimals ?? coin.decimals,
          coin.logo_url || null,
          coin.description || `User-deployed ${coin.token_type} BEP-20 token on BSC Mainnet.`,
          auth.user.uid,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT OR IGNORE INTO crypto_tokens (id, contract_address, symbol, name, decimals, category, price_usd, price_bnb, is_verified, tradable, sellable, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'Community BEP-20', 0, 0, 0, 0, 1, ?, ?)`
        )
        .bind(
          tokenId,
          contractAddr,
          contractInfo.symbol || coin.symbol,
          contractInfo.name || coin.name,
          contractInfo.decimals ?? coin.decimals,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT OR IGNORE INTO marketplace_tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_by_user_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'Community BEP-20', 0, 0, 0, 0, 0, 0, 0, 1, 'user_created', ?, ?, ?)`
        )
        .bind(
          tokenId,
          contractAddr,
          contractInfo.name || coin.name,
          contractInfo.symbol || coin.symbol,
          contractInfo.decimals ?? coin.decimals,
          coin.logo_url || null,
          coin.description || `User-deployed ${coin.token_type} BEP-20 token on BSC Mainnet.`,
          auth.user.uid,
          nowIso,
          nowIso
        ),
      db
        .prepare(
          `INSERT OR IGNORE INTO trading_pairs (id, pair_symbol, base_symbol, quote_symbol, base_token_id, quote_token_id, base_contract, quote_contract, dex_name, last_price_bnb, last_price_usd, is_active, created_at, updated_at)
           VALUES (?, ?, ?, 'BNB', ?, 'tok_bnb_native', ?, '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c', 'PancakeSwap V2', 0, 0, 0, ?, ?)`
        )
        .bind(
          `pair_${String(contractInfo.symbol || coin.symbol).toLowerCase()}_bnb`,
          `${String(contractInfo.symbol || coin.symbol).toUpperCase()}/BNB`,
          String(contractInfo.symbol || coin.symbol).toUpperCase(),
          tokenId,
          contractAddr,
          nowIso,
          nowIso
        ),
    ]);

    await recordSecurityLog(db, {
      userId: auth.user.uid,
      userEmail: auth.user.email,
      eventType: 'bep20_coin_deployed',
      severity: 'info',
      ipAddress: getClientIp(request),
      txHash: normHash,
      details: `Deployed ${coin.name} (${coin.symbol}) at ${contractAddr} on BSC Mainnet`,
    });

    await createNotification(
      db,
      auth.user.uid,
      `${coin.symbol} Smart Contract Deployed`,
      `Contract ${contractAddr} verified on BNB Smart Chain Mainnet (${ver.confirmations} confirmations). Submitted for Marketplace listing review.`,
      'coin'
    );

    const updated = await db.prepare('SELECT * FROM coin_creations WHERE id = ?').bind(coinId).first();
    return jsonRes({
      success: true,
      coin: updated,
      contractAddress: contractAddr,
      onChainInfo: contractInfo,
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to verify contract deployment.' }, 500);
  }
}
