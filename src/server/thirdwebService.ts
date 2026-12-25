// Server-Side thirdweb v1 API Integration for SIMPLE 2X
// Compatible with Cloudflare Workers / Astro 5 (standard fetch, no heavy Node-only SDK bundle).
//
// SECURITY RULES:
// - Reads THIRDWEB_SECRET_KEY strictly from server-side Cloudflare encrypted secrets / runtime env.
// - Never exposes, logs, or returns THIRDWEB_SECRET_KEY in any response or error message.
// - Customer purchases and sales ALWAYS use user-authorized wallet signatures on the client.
// - Server Project Wallet (POST https://api.thirdweb.com/v1/transactions) is strictly for
//   admin-authorized backend operations originating from a verified server Project Wallet address.
// - Never simulates transactions or fakes API authentication success.

import {
  ALL_SUPPORTED_NETWORKS,
  MULTICHAIN_NETWORKS,
  TESTNET_NETWORKS,
  getNetworkByChainId,
  type MultichainNetwork,
} from '../lib/chains';
import { isValidEvmAddress } from '../lib/bnb';
import { resolveServerEnv } from '../lib/database';
import { fetchWithTimeout } from '../utils/http';
import { PLATFORM_FEE_PERCENT } from './fees';

export const THIRDWEB_API_BASE = 'https://api.thirdweb.com/v1';
export const THIRDWEB_TX_ENDPOINT = `${THIRDWEB_API_BASE}/transactions`;
export const THIRDWEB_SERVER_WALLETS_ENDPOINT = `${THIRDWEB_API_BASE}/wallets/server`;

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const DEAD_ADDRESS = '0x000000000000000000000000000000000000dead';

export interface ThirdwebProjectWallet {
  address: string;
  label: string | null;
  type: string;
  createdAt: string | null;
}

export interface ThirdwebSupportedNetworkSummary {
  id: string;
  name: string;
  shortName: string;
  chainId: number;
  family: 'evm' | 'solana';
  isTestnet: boolean;
  nativeSymbol: string;
  thirdwebEvmCompatible: boolean;
}

export interface ThirdwebConfigStatus {
  publicClientIdConfigured: boolean;
  publicClientIdPreview: string;
  secretKeyConfigured: boolean;
  developerTreasuryConfigured: boolean;
  developerTreasuryAddress: string | null;
  configuredProjectWalletAddress: string | null;
  walletConnectConfigured: boolean;
  platformFeePercent: number;
  endpoints: {
    transactions: string;
    serverWallets: string;
  };
  walletSupport: {
    metamask: boolean;
    trustWallet: boolean;
    walletConnect: boolean;
    mobileDeepLinks: boolean;
    externalBrowsers: boolean;
    desktopExtensions: boolean;
    eip6963Discovery: boolean;
  };
  supportedNetworks: ThirdwebSupportedNetworkSummary[];
  evmMainnetCount: number;
  evmTestnetCount: number;
}

export interface ThirdwebAuthVerificationResult {
  configured: boolean;
  authenticated: boolean;
  httpStatus: number | null;
  error: string | null;
  checkedAt: string;
  projectWalletAvailable: boolean;
  projectWallets: ThirdwebProjectWallet[];
}

export interface ThirdwebServerTxCall {
  to: string;
  data?: string;
  value?: string; // Decimal wei string (e.g. "0") or 0x hex string
}

export interface SubmitThirdwebTxParams {
  chainId: number | string;
  from: string;
  transactions: ThirdwebServerTxCall[];
  authorized: boolean;
  idempotencyKey?: string;
}

export interface ThirdwebTxSubmitResult {
  ok: boolean;
  httpStatus: number | null;
  transactionIds: string[];
  rawResult: any;
  error: string | null;
}

export interface ThirdwebTxStatusResult {
  ok: boolean;
  httpStatus: number | null;
  transactionId: string;
  status: string | null;
  transactionHash: string | null;
  chainId: number | null;
  error: string | null;
}

function sanitizeUpstreamText(text: string, secretKey: string): string {
  let clean = String(text || '').slice(0, 400).trim();
  if (secretKey && secretKey.length >= 6) {
    clean = clean.split(secretKey).join('[REDACTED]');
  }
  return clean;
}

function maskClientId(clientId: string): string {
  const val = String(clientId || '').trim();
  if (!val) return '';
  if (val.length <= 10) return `${val.slice(0, 3)}…`;
  return `${val.slice(0, 6)}…${val.slice(-4)}`;
}

function summarizeNetwork(net: MultichainNetwork): ThirdwebSupportedNetworkSummary {
  return {
    id: net.id,
    name: net.name,
    shortName: net.shortName,
    chainId: net.chainId,
    family: net.family,
    isTestnet: net.isTestnet,
    nativeSymbol: net.nativeCurrency.symbol,
    thirdwebEvmCompatible: net.family === 'evm',
  };
}

function getSecretKey(env?: any): string {
  const resolved = resolveServerEnv(env);
  return String(resolved.THIRDWEB_SECRET_KEY || '').trim();
}

function extractProjectWallets(payload: any): ThirdwebProjectWallet[] {
  const candidates =
    Array.isArray(payload?.result?.wallets)
      ? payload.result.wallets
      : Array.isArray(payload?.result)
        ? payload.result
        : Array.isArray(payload?.wallets)
          ? payload.wallets
          : Array.isArray(payload?.data)
            ? payload.data
            : [];

  const seen = new Set<string>();
  const wallets: ThirdwebProjectWallet[] = [];

  for (const item of candidates) {
    const addr = String(item?.address || item?.smartAccountAddress || item?.walletAddress || '').trim();
    if (!addr || !isValidEvmAddress(addr)) continue;
    const key = addr.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    wallets.push({
      address: addr,
      label: item?.label ? String(item.label).slice(0, 120) : null,
      type: String(item?.type || item?.kind || 'server').slice(0, 40),
      createdAt: item?.createdAt ? String(item.createdAt) : null,
    });
  }
  return wallets;
}

/**
 * Returns non-secret configuration status for admin verification and monitoring.
 * Never returns THIRDWEB_SECRET_KEY.
 */
export function getThirdwebConfigStatus(env?: any): ThirdwebConfigStatus {
  const resolved = resolveServerEnv(env);
  const publicClientId = String(resolved.PUBLIC_THIRDWEB_CLIENT_ID || '').trim();
  const secretKey = String(resolved.THIRDWEB_SECRET_KEY || '').trim();
  const devTreasury = String(resolved.DEVELOPER_TREASURY_ADDRESS || '').trim();
  const projectWallet = String(resolved.THIRDWEB_PROJECT_WALLET_ADDRESS || '').trim();
  const wcId = String(resolved.WALLETCONNECT_PROJECT_ID || '').trim();

  const evmMainnets = MULTICHAIN_NETWORKS.filter((n) => n.family === 'evm');
  const evmTestnets = TESTNET_NETWORKS.filter((n) => n.family === 'evm');

  return {
    publicClientIdConfigured: Boolean(publicClientId),
    publicClientIdPreview: maskClientId(publicClientId),
    secretKeyConfigured: Boolean(secretKey),
    developerTreasuryConfigured: Boolean(devTreasury && isValidEvmAddress(devTreasury)),
    developerTreasuryAddress: devTreasury && isValidEvmAddress(devTreasury) ? devTreasury : null,
    configuredProjectWalletAddress:
      projectWallet && isValidEvmAddress(projectWallet) ? projectWallet : null,
    walletConnectConfigured: Boolean(wcId),
    platformFeePercent: PLATFORM_FEE_PERCENT,
    endpoints: {
      transactions: THIRDWEB_TX_ENDPOINT,
      serverWallets: THIRDWEB_SERVER_WALLETS_ENDPOINT,
    },
    walletSupport: {
      metamask: true,
      trustWallet: true,
      walletConnect: Boolean(wcId),
      mobileDeepLinks: true,
      externalBrowsers: true,
      desktopExtensions: true,
      eip6963Discovery: true,
    },
    supportedNetworks: ALL_SUPPORTED_NETWORKS.map(summarizeNetwork),
    evmMainnetCount: evmMainnets.length,
    evmTestnetCount: evmTestnets.length,
  };
}

/**
 * Verifies real thirdweb API authentication and retrieves available server Project Wallets.
 * Never mocks success when credentials are missing or rejected.
 */
export async function verifyThirdwebAuthAndWallets(env?: any): Promise<ThirdwebAuthVerificationResult> {
  const checkedAt = new Date().toISOString();
  const secretKey = getSecretKey(env);
  if (!secretKey) {
    return {
      configured: false,
      authenticated: false,
      httpStatus: null,
      error: 'THIRDWEB_SECRET_KEY is not configured in Cloudflare encrypted secrets.',
      checkedAt,
      projectWalletAvailable: false,
      projectWallets: [],
    };
  }

  try {
    const res = await fetchWithTimeout(
      THIRDWEB_SERVER_WALLETS_ENDPOINT,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-secret-key': secretKey,
        },
      },
      8000
    );

    const rawText = await res.text().catch(() => '');
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const apiMsg =
        parsed?.error?.message ||
        parsed?.message ||
        (res.status === 401 || res.status === 403
          ? 'thirdweb rejected the secret key. Verify THIRDWEB_SECRET_KEY in Cloudflare secrets.'
          : sanitizeUpstreamText(rawText, secretKey) || `thirdweb API returned HTTP ${res.status}.`);
      return {
        configured: true,
        authenticated: false,
        httpStatus: res.status,
        error: sanitizeUpstreamText(String(apiMsg), secretKey),
        checkedAt,
        projectWalletAvailable: false,
        projectWallets: [],
      };
    }

    const wallets = extractProjectWallets(parsed);
    const resolved = resolveServerEnv(env);
    const configuredAddr = String(resolved.THIRDWEB_PROJECT_WALLET_ADDRESS || '').trim();
    if (
      configuredAddr &&
      isValidEvmAddress(configuredAddr) &&
      !wallets.some((w) => w.address.toLowerCase() === configuredAddr.toLowerCase())
    ) {
      // Only mark as available if returned by thirdweb OR explicitly configured separately
      wallets.push({
        address: configuredAddr,
        label: 'Configured Env Project Wallet (verify ownership in thirdweb dashboard)',
        type: 'configured_env',
        createdAt: null,
      });
    }

    return {
      configured: true,
      authenticated: true,
      httpStatus: res.status,
      error: null,
      checkedAt,
      projectWalletAvailable: wallets.length > 0,
      projectWallets: wallets,
    };
  } catch (err: any) {
    return {
      configured: true,
      authenticated: false,
      httpStatus: null,
      error: sanitizeUpstreamText(err?.message || 'Unable to reach thirdweb API.', secretKey),
      checkedAt,
      projectWalletAvailable: false,
      projectWallets: [],
    };
  }
}

/**
 * Submits an admin-authorized backend transaction via POST https://api.thirdweb.com/v1/transactions.
 * Strictly requires `authorized: true` and validates that `from` is a verified server Project Wallet.
 * Customer purchases and sales MUST NOT use this endpoint; they use user-signed wallet transactions.
 */
export async function submitThirdwebServerTransaction(
  params: SubmitThirdwebTxParams,
  env?: any
): Promise<ThirdwebTxSubmitResult> {
  const secretKey = getSecretKey(env);
  if (!secretKey) {
    return {
      ok: false,
      httpStatus: null,
      transactionIds: [],
      rawResult: null,
      error: 'THIRDWEB_SECRET_KEY is not configured in Cloudflare encrypted secrets.',
    };
  }

  if (params.authorized !== true) {
    return {
      ok: false,
      httpStatus: 403,
      transactionIds: [],
      rawResult: null,
      error: 'Explicit backend authorization is required before submitting a Project Wallet transaction.',
    };
  }

  const network = getNetworkByChainId(params.chainId);
  if (!network || network.family !== 'evm') {
    return {
      ok: false,
      httpStatus: 400,
      transactionIds: [],
      rawResult: null,
      error: 'Unsupported EVM network chainId for thirdweb v1 transactions.',
    };
  }

  const fromAddr = String(params.from || '').trim();
  if (!isValidEvmAddress(fromAddr)) {
    return {
      ok: false,
      httpStatus: 400,
      transactionIds: [],
      rawResult: null,
      error: 'Valid EVM Project Wallet address is required for "from".',
    };
  }

  if (!Array.isArray(params.transactions) || params.transactions.length === 0 || params.transactions.length > 10) {
    return {
      ok: false,
      httpStatus: 400,
      transactionIds: [],
      rawResult: null,
      error: 'Provide between 1 and 10 transaction calls.',
    };
  }

  // Validate every call payload strictly
  const normalizedCalls: Array<{ to: string; data?: string; value?: string }> = [];
  for (const tx of params.transactions) {
    const toAddr = String(tx?.to || '').trim();
    const lowerTo = toAddr.toLowerCase();
    if (!isValidEvmAddress(toAddr) || lowerTo === ZERO_ADDRESS || lowerTo === DEAD_ADDRESS) {
      return {
        ok: false,
        httpStatus: 400,
        transactionIds: [],
        rawResult: null,
        error: 'Each transaction call must specify a valid non-zero EVM destination address.',
      };
    }

    const call: { to: string; data?: string; value?: string } = { to: toAddr };
    if (tx.data !== undefined && tx.data !== '') {
      const dataStr = String(tx.data).trim();
      if (!/^0x[0-9a-fA-F]*$/.test(dataStr) || dataStr.length % 2 !== 0) {
        return {
          ok: false,
          httpStatus: 400,
          transactionIds: [],
          rawResult: null,
          error: 'Transaction calldata must be a valid even-length hex string starting with 0x.',
        };
      }
      call.data = dataStr;
    }

    if (tx.value !== undefined && tx.value !== '') {
      const valStr = String(tx.value).trim();
      if (!/^\d+$/.test(valStr) && !/^0x[0-9a-fA-F]+$/.test(valStr)) {
        return {
          ok: false,
          httpStatus: 400,
          transactionIds: [],
          rawResult: null,
          error: 'Transaction value must be a non-negative wei integer string or 0x hex string.',
        };
      }
      call.value = valStr;
    }

    normalizedCalls.push(call);
  }

  // Verify `from` belongs to an authenticated thirdweb Project Wallet (prevents unauthorized customer transfers)
  const verification = await verifyThirdwebAuthAndWallets(env);
  if (!verification.authenticated) {
    return {
      ok: false,
      httpStatus: verification.httpStatus,
      transactionIds: [],
      rawResult: null,
      error: verification.error || 'thirdweb authentication failed.',
    };
  }

  const isOwnedServerWallet = verification.projectWallets.some(
    (w) => w.address.toLowerCase() === fromAddr.toLowerCase() && w.type !== 'configured_env'
  );
  if (!isOwnedServerWallet) {
    return {
      ok: false,
      httpStatus: 403,
      transactionIds: [],
      rawResult: null,
      error:
        'The "from" address must match a verified thirdweb server Project Wallet. Customer wallets cannot be controlled server-side.',
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-secret-key': secretKey,
  };
  if (params.idempotencyKey) {
    headers['x-idempotency-key'] = String(params.idempotencyKey).slice(0, 128);
  }

  try {
    const res = await fetchWithTimeout(
      THIRDWEB_TX_ENDPOINT,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          chainId: network.chainId,
          from: fromAddr,
          transactions: normalizedCalls,
        }),
      },
      12000
    );

    const rawText = await res.text().catch(() => '');
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const apiMsg =
        parsed?.error?.message ||
        parsed?.message ||
        sanitizeUpstreamText(rawText, secretKey) ||
        `thirdweb transactions API returned HTTP ${res.status}.`;
      return {
        ok: false,
        httpStatus: res.status,
        transactionIds: [],
        rawResult: null,
        error: sanitizeUpstreamText(String(apiMsg), secretKey),
      };
    }

    const txIds: string[] = Array.isArray(parsed?.result?.transactionIds)
      ? parsed.result.transactionIds.map((id: any) => String(id)).filter(Boolean)
      : parsed?.result?.transactionId
        ? [String(parsed.result.transactionId)]
        : parsed?.transactionId
          ? [String(parsed.transactionId)]
          : [];

    return {
      ok: true,
      httpStatus: res.status,
      transactionIds: txIds,
      rawResult: {
        queueIds: txIds,
        chainId: network.chainId,
        network: network.name,
      },
      error: null,
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: null,
      transactionIds: [],
      rawResult: null,
      error: sanitizeUpstreamText(err?.message || 'Network error calling thirdweb transactions API.', secretKey),
    };
  }
}

/**
 * Monitors a submitted thirdweb transaction status via GET https://api.thirdweb.com/v1/transactions/:id.
 */
export async function getThirdwebTransactionStatus(
  transactionId: string,
  env?: any
): Promise<ThirdwebTxStatusResult> {
  const txId = String(transactionId || '').trim();
  if (!txId || !/^[a-zA-Z0-9_-]{6,128}$/.test(txId)) {
    return {
      ok: false,
      httpStatus: 400,
      transactionId: txId,
      status: null,
      transactionHash: null,
      chainId: null,
      error: 'Valid thirdweb transaction ID is required.',
    };
  }

  const secretKey = getSecretKey(env);
  if (!secretKey) {
    return {
      ok: false,
      httpStatus: null,
      transactionId: txId,
      status: null,
      transactionHash: null,
      chainId: null,
      error: 'THIRDWEB_SECRET_KEY is not configured in Cloudflare encrypted secrets.',
    };
  }

  try {
    const res = await fetchWithTimeout(
      `${THIRDWEB_TX_ENDPOINT}/${encodeURIComponent(txId)}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'x-secret-key': secretKey,
        },
      },
      8000
    );

    const rawText = await res.text().catch(() => '');
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      const apiMsg =
        parsed?.error?.message ||
        parsed?.message ||
        sanitizeUpstreamText(rawText, secretKey) ||
        `thirdweb status API returned HTTP ${res.status}.`;
      return {
        ok: false,
        httpStatus: res.status,
        transactionId: txId,
        status: null,
        transactionHash: null,
        chainId: null,
        error: sanitizeUpstreamText(String(apiMsg), secretKey),
      };
    }

    const result = parsed?.result || parsed || {};
    return {
      ok: true,
      httpStatus: res.status,
      transactionId: txId,
      status: result?.status ? String(result.status) : null,
      transactionHash: result?.transactionHash ? String(result.transactionHash) : null,
      chainId: result?.chainId ? Number(result.chainId) : null,
      error: null,
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: null,
      transactionId: txId,
      status: null,
      transactionHash: null,
      chainId: null,
      error: sanitizeUpstreamText(err?.message || 'Failed to query thirdweb transaction status.', secretKey),
    };
  }
}
