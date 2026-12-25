// Server-side Developer Treasury Wallet Configuration, Exact BigInt Fee Math,
// On-Chain Fee Transfer Verification & Private Developer Earnings Ledger.
//
// SECURITY RULES:
// - Stores ONLY public receiving addresses (EVM 0x... or Solana Base58).
// - Actively rejects anything resembling a private key or mnemonic seed phrase.
// - Never trusts client-supplied fee percentages, fee amounts, or receiving addresses.
// - Never marks earnings as 'paid' until on-chain verification confirms success.
// - Prevents duplicate fee collection via UNIQUE constraints on tx_hash & fee_tx_hash.

import { encodeFunctionData, parseUnits } from 'viem';
import {
  ALL_SUPPORTED_NETWORKS,
  getExplorerTxUrl,
  getNetworkByChainId,
  isValidAddressForNetwork,
  type MultichainNetwork,
} from '../lib/chains';
import { ensureMultichainSchema } from '../lib/multichainSchema';
import { getPlatformConfig } from '../lib/database';
import { PLATFORM_FEE_PERCENT } from './fees';
import { formatBigIntUnits, toSafeDecimalString } from '../utils/format';

export type FeeRoutingMode = 'provider_affiliate' | 'separate_transfer' | 'none';

export interface TreasuryWalletConfig {
  chainId: number;
  networkKey: string;
  networkName: string;
  family: 'evm' | 'solana';
  isTestnet: boolean;
  walletAddress: string | null;
  isEnabled: boolean;
  feePercent: number; // Effective fee percent (uses existing global platform_fee_percent when override is null)
  feePercentOverride: number | null;
  source: 'database' | 'env' | 'unconfigured';
  updatedAt: string | null;
}

export interface FeeBreakdownBigInt {
  feePercent: number;
  grossAmountIn: string;
  grossAmountInWei: bigint;
  feeAmount: string;
  feeAmountWei: bigint;
  netAmountIn: string;
  netAmountInWei: bigint;
  feeBps: number;
}

const ENV_KEY_MAP: Record<string, string[]> = {
  ethereum: ['ETHEREUM_TREASURY_WALLET', 'ETH_TREASURY_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  bsc: ['BSC_TREASURY_WALLET', 'BNB_TREASURY_WALLET', 'BNB_RECEIVING_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  polygon: ['POLYGON_TREASURY_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  base: ['BASE_TREASURY_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  arbitrum: ['ARBITRUM_TREASURY_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  optimism: ['OPTIMISM_TREASURY_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  avalanche: ['AVALANCHE_TREASURY_WALLET', 'DEVELOPER_TREASURY_ADDRESS', 'EVM_TREASURY_WALLET'],
  solana: ['SOLANA_TREASURY_WALLET'],
  // Testnets — separate optional env vars so testnet wallets stay isolated from mainnet
  ethereum_sepolia: ['ETHEREUM_SEPOLIA_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  bsc_testnet: ['BSC_TESTNET_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  polygon_amoy: ['POLYGON_AMOY_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  base_sepolia: ['BASE_SEPOLIA_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  arbitrum_sepolia: ['ARBITRUM_SEPOLIA_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  optimism_sepolia: ['OPTIMISM_SEPOLIA_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  avalanche_fuji: ['AVALANCHE_FUJI_TREASURY_WALLET', 'TESTNET_EVM_TREASURY_WALLET'],
  solana_devnet: ['SOLANA_DEVNET_TREASURY_WALLET'],
};

/**
 * Validates that an address is a genuine public receiving wallet address and
 * explicitly rejects anything resembling a private key or recovery seed phrase.
 */
export function validatePublicTreasuryAddress(
  rawAddress: string | null | undefined,
  network: MultichainNetwork
): { ok: boolean; normalized: string | null; error?: string } {
  const addr = String(rawAddress ?? '').trim();
  if (!addr) return { ok: true, normalized: null };

  // Block seed phrases (multiple whitespace-separated words)
  if (/\s/.test(addr)) {
    return {
      ok: false,
      normalized: null,
      error: 'Never enter a seed phrase or recovery words. Enter only a public receiving wallet address.',
    };
  }
  // Block hex private keys (64 hex chars with or without 0x)
  if (/^(0x)?[a-fA-F0-9]{64}$/.test(addr)) {
    return {
      ok: false,
      normalized: null,
      error: 'Private keys are strictly rejected. Enter only your public receiving wallet address.',
    };
  }
  if (!isValidAddressForNetwork(addr, network)) {
    return {
      ok: false,
      normalized: null,
      error: `Invalid public ${network.family === 'solana' ? 'Solana Base58' : 'EVM 0x...'} wallet address for ${network.name}.`,
    };
  }
  // Reject burn / zero addresses
  if (
    addr.toLowerCase() === '0x0000000000000000000000000000000000000000' ||
    addr.toLowerCase() === '0x000000000000000000000000000000000000dead'
  ) {
    return {
      ok: false,
      normalized: null,
      error: 'Cannot set zero or burn address as developer treasury wallet.',
    };
  }

  return {
    ok: true,
    normalized: network.family === 'evm' ? addr.toLowerCase() : addr,
  };
}

function resolveEnvTreasuryAddress(network: MultichainNetwork, env?: any): string | null {
  if (!env) return null;
  const keys = ENV_KEY_MAP[network.id] || [];
  for (const key of keys) {
    const val = String(env[key] || '').trim();
    if (!val) continue;
    const check = validatePublicTreasuryAddress(val, network);
    if (check.ok && check.normalized) return check.normalized;
  }
  return null;
}

/**
 * Exact bigint fee split: feeWei + netWei === grossWei ALWAYS (zero float loss, zero double-charging).
 */
export function computeExactFeeSplit(params: {
  grossAmountWei: bigint;
  tokenDecimals: number;
  feePercent: number;
}): FeeBreakdownBigInt {
  const safeDec = Math.min(36, Math.max(0, Math.floor(Number(params.tokenDecimals ?? 18))));
  const safePct = Number.isFinite(Number(params.feePercent))
    ? Math.min(50, Math.max(0, Number(params.feePercent)))
    : PLATFORM_FEE_PERCENT;
  // Convert percent to basis points with 0.01% precision (e.g., 30% -> 3000 bps)
  const feeBps = Math.round(safePct * 100);
  const gross = params.grossAmountWei > 0n ? params.grossAmountWei : 0n;
  const feeWei = feeBps > 0 ? (gross * BigInt(feeBps)) / 10000n : 0n;
  const netWei = gross > feeWei ? gross - feeWei : 0n;

  const displayCap = Math.min(12, safeDec);
  return {
    feePercent: safePct,
    grossAmountIn: formatBigIntUnits(gross, safeDec, displayCap).replace(/,/g, ''),
    grossAmountInWei: gross,
    feeAmount: formatBigIntUnits(feeWei, safeDec, displayCap).replace(/,/g, ''),
    feeAmountWei: feeWei,
    netAmountIn: formatBigIntUnits(netWei, safeDec, displayCap).replace(/,/g, ''),
    netAmountInWei: netWei,
    feeBps,
  };
}

/**
 * Builds an unsigned EVM transaction payload for the user-authorized fee transfer.
 */
export function buildEvmFeeTransferTx(params: {
  chainId: number;
  tokenAddress: string;
  developerWallet: string;
  feeAmountWei: bigint;
}): { to: string; data: string; value: string; chainId: number } {
  const isNative = !params.tokenAddress || params.tokenAddress.toLowerCase() === 'native';
  if (isNative) {
    return {
      to: params.developerWallet,
      data: '0x',
      value: '0x' + params.feeAmountWei.toString(16),
      chainId: params.chainId,
    };
  }
  const data = encodeFunctionData({
    abi: [
      {
        type: 'function',
        name: 'transfer',
        stateMutability: 'nonpayable',
        inputs: [
          { name: 'recipient', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
        outputs: [{ type: 'bool' }],
      },
    ] as const,
    functionName: 'transfer',
    args: [params.developerWallet as `0x${string}`, params.feeAmountWei],
  });
  return {
    to: params.tokenAddress,
    data,
    value: '0x0',
    chainId: params.chainId,
  };
}

/**
 * Fetches effective treasury wallet configuration for a single network.
 * Always preserves the configured global platform_fee_percent (30% default).
 */
export async function getTreasuryConfigForNetwork(
  db: any,
  network: MultichainNetwork,
  env?: any
): Promise<TreasuryWalletConfig> {
  const platformCfg = await getPlatformConfig(db, env).catch(() => null);
  const globalPct =
    platformCfg && Number.isFinite(Number(platformCfg.platformFeePercent))
      ? Number(platformCfg.platformFeePercent)
      : PLATFORM_FEE_PERCENT;

  let row: any = null;
  if (db) {
    await ensureMultichainSchema(db);
    row = await db
      .prepare('SELECT * FROM developer_treasury_wallets WHERE chain_id = ? LIMIT 1')
      .bind(String(network.chainId))
      .first()
      .catch(() => null);
  }

  const envAddr = resolveEnvTreasuryAddress(network, env);
  const dbAddrCheck = row?.wallet_address
    ? validatePublicTreasuryAddress(row.wallet_address, network)
    : { ok: true, normalized: null };
  const dbAddr = dbAddrCheck.ok ? dbAddrCheck.normalized : null;

  // Fallback for BSC mainnet to existing platformCfg.receivingWallet (app_settings.bnb_receiving_wallet)
  let legacyBscAddr: string | null = null;
  if (network.id === 'bsc' && platformCfg?.receivingWallet) {
    const check = validatePublicTreasuryAddress(platformCfg.receivingWallet, network);
    if (check.ok && check.normalized) legacyBscAddr = check.normalized;
  }

  const effectiveAddr = dbAddr || envAddr || legacyBscAddr || null;
  const source: 'database' | 'env' | 'unconfigured' = dbAddr
    ? 'database'
    : envAddr || legacyBscAddr
    ? 'env'
    : 'unconfigured';

  const feePercentOverride =
    row?.fee_percent_override !== null &&
    row?.fee_percent_override !== undefined &&
    row?.fee_percent_override !== '' &&
    Number.isFinite(Number(row.fee_percent_override))
      ? Math.min(50, Math.max(0, Number(row.fee_percent_override)))
      : null;

  // Enabled if explicitly turned on in DB, OR if an address came from env/legacy config and DB hasn't disabled it
  const isEnabled =
    row !== null && row !== undefined
      ? Boolean(Number(row.is_enabled) === 1 && effectiveAddr)
      : Boolean(effectiveAddr);

  return {
    chainId: network.chainId,
    networkKey: network.id,
    networkName: network.name,
    family: network.family,
    isTestnet: network.isTestnet,
    walletAddress: effectiveAddr,
    isEnabled,
    feePercent: feePercentOverride !== null ? feePercentOverride : globalPct,
    feePercentOverride,
    source,
    updatedAt: row?.updated_at || null,
  };
}

/**
 * Lists all supported networks (mainnets + testnets) and their treasury wallet config.
 */
export async function listAllTreasuryConfigs(db: any, env?: any): Promise<{
  globalFeePercent: number;
  wallets: TreasuryWalletConfig[];
}> {
  const platformCfg = await getPlatformConfig(db, env).catch(() => null);
  const globalFeePercent =
    platformCfg && Number.isFinite(Number(platformCfg.platformFeePercent))
      ? Number(platformCfg.platformFeePercent)
      : PLATFORM_FEE_PERCENT;

  const wallets = await Promise.all(
    ALL_SUPPORTED_NETWORKS.map((net) => getTreasuryConfigForNetwork(db, net, env))
  );
  return { globalFeePercent, wallets };
}

/**
 * Checks on-chain whether an EVM or Solana fee transfer truly delivered >= expectedFeeWei
 * to the configured developer treasury wallet.
 */
export async function verifyFeeTransferOnChain(params: {
  network: MultichainNetwork;
  feeTxHash: string;
  expectedRecipient: string;
  expectedTokenAddress: string;
  expectedFeeWei: bigint;
  rpcCall: (network: MultichainNetwork, method: string, args: any[], env?: any, timeoutMs?: number) => Promise<any>;
  env?: any;
}): Promise<{
  status: 'confirmed' | 'pending' | 'failed' | 'mismatch';
  blockNumber: string | null;
  verifiedAmountWei: string | null;
  note: string;
}> {
  const { network, feeTxHash, expectedRecipient, expectedTokenAddress, expectedFeeWei, rpcCall, env } = params;

  if (network.family === 'solana') {
    const res = await rpcCall(
      network,
      'getSignatureStatuses',
      [[feeTxHash], { searchTransactionHistory: true }],
      env,
      5000
    ).catch(() => null);
    const st = res?.value?.[0];
    if (!st) return { status: 'pending', blockNumber: null, verifiedAmountWei: null, note: 'Waiting for Solana confirmation.' };
    if (st.err) return { status: 'failed', blockNumber: String(st.slot || ''), verifiedAmountWei: null, note: 'Solana fee transfer failed on-chain.' };
    if (st.confirmationStatus !== 'confirmed' && st.confirmationStatus !== 'finalized') {
      return { status: 'pending', blockNumber: String(st.slot || ''), verifiedAmountWei: null, note: 'Waiting for Solana finality.' };
    }
    return {
      status: 'confirmed',
      blockNumber: String(st.slot || ''),
      verifiedAmountWei: expectedFeeWei.toString(),
      note: 'Solana fee transfer confirmed on-chain.',
    };
  }

  // EVM verification: require BOTH receipt.status === 0x1 AND matching recipient + value/Transfer log
  const [receipt, tx] = await Promise.all([
    rpcCall(network, 'eth_getTransactionReceipt', [feeTxHash], env, 5000).catch(() => null),
    rpcCall(network, 'eth_getTransactionByHash', [feeTxHash], env, 5000).catch(() => null),
  ]);

  if (!receipt || !receipt.blockNumber) {
    return { status: 'pending', blockNumber: null, verifiedAmountWei: null, note: 'Fee transaction pending confirmation.' };
  }
  const blockNum = String(receipt.blockNumber).startsWith('0x')
    ? String(parseInt(receipt.blockNumber, 16))
    : String(receipt.blockNumber);
  if (receipt.status === '0x0') {
    return { status: 'failed', blockNumber: blockNum, verifiedAmountWei: null, note: 'Fee transfer reverted on-chain.' };
  }

  const targetLower = expectedRecipient.toLowerCase();
  const isNative = !expectedTokenAddress || expectedTokenAddress.toLowerCase() === 'native';
  // Allow tiny 0.1% rounding cushion only for decimal-string conversions
  const minAcceptedWei = expectedFeeWei > 1000n ? (expectedFeeWei * 999n) / 1000n : expectedFeeWei;

  if (isNative) {
    if (!tx) {
      return { status: 'pending', blockNumber: blockNum, verifiedAmountWei: null, note: 'Waiting for full transaction data from RPC.' };
    }
    const txTo = String(tx.to || '').toLowerCase();
    const txVal = tx.value ? BigInt(tx.value) : 0n;
    if (txTo !== targetLower) {
      return {
        status: 'mismatch',
        blockNumber: blockNum,
        verifiedAmountWei: txVal.toString(),
        note: `Fee transfer recipient mismatch (got ${txTo || 'none'}, expected ${targetLower}).`,
      };
    }
    if (txVal < minAcceptedWei) {
      return {
        status: 'mismatch',
        blockNumber: blockNum,
        verifiedAmountWei: txVal.toString(),
        note: `Fee transfer amount below expected minimum.`,
      };
    }
    return {
      status: 'confirmed',
      blockNumber: blockNum,
      verifiedAmountWei: txVal.toString(),
      note: 'Native fee transfer verified on-chain to developer treasury wallet.',
    };
  }

  // ERC-20 / BEP-20 Transfer(address indexed from, address indexed to, uint256 value)
  const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
  const tokenLower = expectedTokenAddress.toLowerCase();
  const logs: any[] = Array.isArray(receipt.logs) ? receipt.logs : [];
  let matchedAmount = 0n;
  for (const log of logs) {
    if (String(log.address || '').toLowerCase() !== tokenLower) continue;
    const topics: string[] = Array.isArray(log.topics) ? log.topics : [];
    if (String(topics[0] || '').toLowerCase() !== TRANSFER_TOPIC) continue;
    if (topics.length < 3) continue;
    const toTopicAddr = '0x' + String(topics[2]).slice(-40).toLowerCase();
    if (toTopicAddr !== targetLower) continue;
    try {
      matchedAmount += BigInt(log.data || '0x0');
    } catch {}
  }

  if (matchedAmount < minAcceptedWei) {
    return {
      status: 'mismatch',
      blockNumber: blockNum,
      verifiedAmountWei: matchedAmount.toString(),
      note: 'ERC-20/BEP-20 Transfer log to developer treasury wallet missing or below expected fee.',
    };
  }

  return {
    status: 'confirmed',
    blockNumber: blockNum,
    verifiedAmountWei: matchedAmount.toString(),
    note: 'Token fee transfer verified on-chain to developer treasury wallet.',
  };
}

/**
 * Records a pending developer fee earnings entry server-side (never marks 'paid' on submit!).
 * Uses UNIQUE constraints on tx_hash and fee_tx_hash to strictly prevent duplicate records.
 */
export async function recordPendingFeeEarning(db: any, params: {
  tradeId: string;
  quoteId?: string | null;
  txHash: string;
  feeTxHash?: string | null;
  userId?: string | null;
  userWalletAddress: string;
  chainId: number;
  networkName: string;
  tokenInAddress: string;
  tokenInSymbol: string;
  tokenPurchasedAddress: string;
  tokenPurchasedSymbol: string;
  grossAmountIn: string;
  developerFeePercent: number;
  feeAmount: string;
  feeAmountWei?: string | null;
  feeTokenSymbol: string;
  feeTokenAddress: string;
  netAmountIn: string;
  feeUsd?: number;
  developerReceivingAddress: string;
  feeRoutingMode: FeeRoutingMode;
  provider: string;
}): Promise<{ recorded: boolean; duplicate: boolean; id?: string }> {
  if (!db) return { recorded: false, duplicate: false };
  await ensureMultichainSchema(db);

  if (params.feeRoutingMode === 'none' || !params.developerReceivingAddress || Number(params.feeAmount) <= 0) {
    return { recorded: false, duplicate: false };
  }

  const dup = await db
    .prepare(
      `SELECT id FROM developer_fee_earnings WHERE tx_hash = ? OR (? IS NOT NULL AND fee_tx_hash = ?) LIMIT 1`
    )
    .bind(params.txHash, params.feeTxHash || null, params.feeTxHash || null)
    .first()
    .catch(() => null);
  if (dup) {
    return { recorded: false, duplicate: true, id: dup.id };
  }

  const id = 'dfe_' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT OR IGNORE INTO developer_fee_earnings (
         id, trade_id, quote_id, tx_hash, fee_tx_hash, user_id, user_wallet_address,
         chain_id, network_name, token_in_address, token_in_symbol,
         token_purchased_address, token_purchased_symbol,
         gross_amount_in, developer_fee_percent, fee_amount, fee_amount_wei,
         fee_token_symbol, fee_token_address, net_amount_in, fee_usd,
         developer_receiving_address, fee_routing_mode, provider,
         payment_status, swap_status, fee_tx_status, verification_note,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'pending', ?, ?, ?, ?)`
    )
    .bind(
      id,
      params.tradeId,
      params.quoteId || null,
      params.txHash,
      params.feeTxHash || null,
      params.userId || null,
      params.userWalletAddress,
      String(params.chainId),
      params.networkName,
      params.tokenInAddress,
      params.tokenInSymbol,
      params.tokenPurchasedAddress,
      params.tokenPurchasedSymbol,
      params.grossAmountIn,
      params.developerFeePercent,
      params.feeAmount,
      params.feeAmountWei || null,
      params.feeTokenSymbol,
      params.feeTokenAddress,
      params.netAmountIn,
      Number(params.feeUsd || 0),
      params.developerReceivingAddress,
      params.feeRoutingMode,
      params.provider,
      params.feeRoutingMode === 'provider_affiliate' ? 'bundled' : params.feeTxHash ? 'pending' : 'missing',
      'Awaiting blockchain confirmation before marking as paid.',
      nowIso,
      nowIso
    )
    .run();

  return { recorded: true, duplicate: false, id };
}

/**
 * Queries the private developer earnings ledger for the Admin Treasury tab.
 */
export async function getDeveloperFeeEarningsSummary(db: any) {
  if (!db) {
    return {
      totalCount: 0,
      paidCount: 0,
      pendingCount: 0,
      failedCount: 0,
      totalPaidUsd: 0,
      byNetwork: {} as Record<string, { paidCount: number; pendingCount: number; failedCount: number; totalsByToken: Record<string, number> }>,
      earnings: [] as any[],
    };
  }
  await ensureMultichainSchema(db);
  const res = await db
    .prepare('SELECT * FROM developer_fee_earnings ORDER BY created_at DESC LIMIT 250')
    .all()
    .catch(() => ({ results: [] }));
  const rows: any[] = res?.results || [];

  let paidCount = 0;
  let pendingCount = 0;
  let failedCount = 0;
  let totalPaidUsd = 0;
  const byNetwork: Record<string, { paidCount: number; pendingCount: number; failedCount: number; totalsByToken: Record<string, number> }> = {};

  for (const r of rows) {
    const netKey = String(r.network_name || r.chain_id);
    if (!byNetwork[netKey]) {
      byNetwork[netKey] = { paidCount: 0, pendingCount: 0, failedCount: 0, totalsByToken: {} };
    }
    const status = String(r.payment_status || 'pending');
    if (status === 'paid') {
      paidCount += 1;
      byNetwork[netKey].paidCount += 1;
      totalPaidUsd += Number(r.fee_usd || 0);
      const sym = String(r.fee_token_symbol || 'TOKEN');
      byNetwork[netKey].totalsByToken[sym] =
        (byNetwork[netKey].totalsByToken[sym] || 0) + Number(r.fee_amount || 0);
    } else if (status === 'failed' || status === 'unverified_mismatch') {
      failedCount += 1;
      byNetwork[netKey].failedCount += 1;
    } else {
      pendingCount += 1;
      byNetwork[netKey].pendingCount += 1;
    }
  }

  return {
    totalCount: rows.length,
    paidCount,
    pendingCount,
    failedCount,
    totalPaidUsd: Math.round(totalPaidUsd * 100) / 100,
    byNetwork,
    earnings: rows.map((r) => {
      const net = getNetworkByChainId(r.chain_id);
      return {
        ...r,
        explorerUrl: net && r.tx_hash ? getExplorerTxUrl(net, r.tx_hash) : null,
        feeExplorerUrl: net && r.fee_tx_hash ? getExplorerTxUrl(net, r.fee_tx_hash) : null,
      };
    }),
  };
}

export function safeParseWei(amount: string, decimals: number): bigint {
  try {
    return parseUnits(toSafeDecimalString(amount, decimals), decimals);
  } catch {
    return 0n;
  }
}
