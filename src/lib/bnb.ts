import {
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  formatEther,
  formatUnits,
  http,
  parseEther,
  parseUnits,
} from 'viem';
import { toSafeDecimalString } from '../utils/format';
import { bsc } from 'viem/chains';
import { BEP20_ARTIFACTS } from './bep20Artifacts';

export const BSC_CHAIN_ID = 56;
export const BSC_CHAIN_HEX = '0x38';
export const DEFAULT_BNB_RPC_URL = 'https://bsc-dataseed.binance.org/';
export const FALLBACK_BSC_RPCS = [
  'https://bsc-dataseed.binance.org/',
  'https://bsc-dataseed1.defibit.io/',
  'https://bsc-dataseed1.ninicoin.io/',
  'https://bsc-rpc.publicnode.com',
];
export const BSC_EXPLORER_URL = 'https://bscscan.com';
export const PANCAKESWAP_V2_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
export const PANCAKESWAP_V2_FACTORY = '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73';
export const WBNB_ADDRESS = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
export const USDT_BSC_ADDRESS = '0x55d398326f99059fF775485246999027B3197955';
export const USDC_BSC_ADDRESS = '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d';
export const FDUSD_BSC_ADDRESS = '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409';
export const BUSD_BSC_ADDRESS = '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56';
export const NATIVE_BNB_CONTRACT = 'native';
export const BSC_MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
export const DEFAULT_REQUIRED_CONFIRMATIONS = 2;

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const WBNB_DEPOSIT_TOPIC =
  '0xe1fffcc4923d04b559f4d29a8bfc6cda04eb5b0d3c460751c2402c5c5cc9109c';
export const WBNB_WITHDRAWAL_TOPIC =
  '0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65';

const MULTICALL3_ABI = [
  {
    type: 'function',
    name: 'aggregate3',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'calls',
        type: 'tuple[]',
        components: [
          { name: 'target', type: 'address' },
          { name: 'allowFailure', type: 'bool' },
          { name: 'callData', type: 'bytes' },
        ],
      },
    ],
    outputs: [
      {
        name: 'returnData',
        type: 'tuple[]',
        components: [
          { name: 'success', type: 'bool' },
          { name: 'returnData', type: 'bytes' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'getEthBalance',
    stateMutability: 'view',
    inputs: [{ name: 'addr', type: 'address' }],
    outputs: [{ name: 'balance', type: 'uint256' }],
  },
] as const;

const ERC20_VIEW_ABI = [
  {
    type: 'function',
    name: 'name',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'string' }],
  },
  {
    type: 'function',
    name: 'symbol',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'string' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint8' }],
  },
  {
    type: 'function',
    name: 'totalSupply',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const PANCAKE_ROUTER_ABI = [
  {
    type: 'function',
    name: 'getAmountsOut',
    stateMutability: 'view',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'path', type: 'address[]' },
    ],
    outputs: [{ name: 'amounts', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'swapExactETHForTokens',
    stateMutability: 'payable',
    inputs: [
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amounts', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'swapExactTokensForETH',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [{ name: 'amounts', type: 'uint256[]' }],
  },
  {
    type: 'function',
    name: 'swapExactTokensForETHSupportingFeeOnTransferTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

const PANCAKE_FACTORY_ABI = [
  {
    type: 'function',
    name: 'getPair',
    stateMutability: 'view',
    inputs: [
      { name: 'tokenA', type: 'address' },
      { name: 'tokenB', type: 'address' },
    ],
    outputs: [{ name: 'pair', type: 'address' }],
  },
] as const;

const PANCAKE_PAIR_ABI = [
  {
    type: 'function',
    name: 'token0',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  {
    type: 'function',
    name: 'getReserves',
    stateMutability: 'view',
    inputs: [],
    outputs: [
      { name: 'reserve0', type: 'uint112' },
      { name: 'reserve1', type: 'uint112' },
      { name: 'blockTimestampLast', type: 'uint32' },
    ],
  },
] as const;

export { PANCAKE_ROUTER_ABI, PANCAKE_FACTORY_ABI, PANCAKE_PAIR_ABI, ERC20_VIEW_ABI, BEP20_ARTIFACTS };

export function isValidEvmAddress(addr?: string | null): addr is `0x${string}` {
  if (!addr) return false;
  const trimmed = String(addr).trim();
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed) && trimmed.toLowerCase() !== ZERO_ADDRESS;
}

export function isValidTxHash(hash?: string | null): hash is `0x${string}` {
  if (!hash) return false;
  return /^0x[a-fA-F0-9]{64}$/.test(String(hash).trim());
}

export function normalizeAddress(addr: string): string {
  return String(addr || '').trim().toLowerCase();
}

export function isValidSafeRpcUrl(rawUrl?: string | null): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(String(rawUrl).trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '169.254.169.254'
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function bnbToWei(bnbAmount: number | string): bigint {
  const clean = typeof bnbAmount === 'number' ? bnbAmount.toFixed(18).replace(/\.?0+$/, '') || '0' : String(bnbAmount).trim();
  return parseEther(clean as `${number}`);
}

export function weiToBnb(wei: bigint | string): number {
  const bi = typeof wei === 'bigint' ? wei : BigInt(wei || 0);
  const num = Number(formatEther(bi));
  return Number.isFinite(num) ? Math.round(num * 1e8) / 1e8 : 0;
}

export function roundBnb(val: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 1e8) / 1e8;
}

let lastHealthyRpcUrl: string | null = null;

function buildOrderedRpcList(rpcUrl: string): string[] {
  const primary = isValidSafeRpcUrl(rpcUrl) ? rpcUrl : DEFAULT_BNB_RPC_URL;
  const list = [
    ...(lastHealthyRpcUrl ? [lastHealthyRpcUrl] : []),
    primary,
    ...FALLBACK_BSC_RPCS,
  ];
  return Array.from(new Set(list));
}

export async function rpcCall(
  rpcUrl: string,
  method: string,
  params: any[] = [],
  timeoutMs: number = 3400
): Promise<any> {
  const endpoints = buildOrderedRpcList(rpcUrl);

  let lastError: Error | null = null;
  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: controller.signal,
      });

      if (!res.ok) {
        lastError = new Error(`RPC HTTP ${res.status}`);
        continue;
      }
      const data: any = await res.json();
      if (data?.error) {
        lastError = new Error(data.error?.message || 'BNB RPC error');
        // Do not retry deterministic EVM execution reverts
        if (method === 'eth_call') throw lastError;
        continue;
      }
      lastHealthyRpcUrl = endpoint;
      return data?.result;
    } catch (err: any) {
      lastError = err instanceof Error ? err : new Error('RPC connection error');
      if (method === 'eth_call' && lastError.message.toLowerCase().includes('revert')) {
        throw lastError;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Unable to reach BNB Smart Chain RPC.');
}

export async function rpcBatchCall(
  rpcUrl: string,
  calls: Array<{ method: string; params: any[] }>,
  timeoutMs: number = 3800
): Promise<Array<{ ok: boolean; result?: any; error?: string }>> {
  if (calls.length === 0) return [];
  const endpoints = buildOrderedRpcList(rpcUrl);
  const payload = calls.map((c, idx) => ({
    jsonrpc: '2.0',
    id: idx + 1,
    method: c.method,
    params: c.params,
  }));

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const raw: any = await res.json();
      if (!Array.isArray(raw)) continue;
      lastHealthyRpcUrl = endpoint;
      const byId = new Map<number, any>();
      for (const item of raw) byId.set(Number(item?.id), item);
      return calls.map((_, idx) => {
        const entry = byId.get(idx + 1);
        if (!entry || entry.error) {
          return { ok: false, error: entry?.error?.message || 'RPC call reverted' };
        }
        return { ok: true, result: entry.result };
      });
    } catch {
      // Try next healthy RPC
    } finally {
      clearTimeout(timer);
    }
  }

  return Promise.all(
    calls.map(async (c) => {
      try {
        const result = await rpcCall(rpcUrl, c.method, c.params, timeoutMs);
        return { ok: true, result };
      } catch (e: any) {
        return { ok: false, error: e?.message || 'RPC call failed' };
      }
    })
  );
}

export interface VerifiedBnbTxResult {
  valid: boolean;
  error?: string;
  txHash: string;
  chainId: number;
  from: string;
  to: string | null;
  valueWei: string;
  valueBnb: number;
  blockNumber: number;
  latestBlock: number;
  confirmations: number;
  gasUsed: string;
  effectiveGasPrice: string;
  gasFeeBnb: number;
  contractAddress: string | null;
  input: string;
  logs: any[];
}

export async function verifyBnbTransaction(params: {
  rpcUrl: string;
  txHash: string;
  expectedChainId?: number;
  expectedTo?: string | null;
  allowedRecipients?: string[];
  expectedFrom?: string | null;
  minValueBnb?: number;
  requireContractCreation?: boolean;
  requiredConfirmations?: number;
}): Promise<VerifiedBnbTxResult> {
  const {
    rpcUrl,
    txHash,
    expectedChainId = BSC_CHAIN_ID,
    expectedTo,
    allowedRecipients,
    expectedFrom,
    minValueBnb = 0,
    requireContractCreation = false,
    requiredConfirmations = DEFAULT_REQUIRED_CONFIRMATIONS,
  } = params;

  const cleanHash = String(txHash || '').trim();
  if (!isValidTxHash(cleanHash)) {
    return {
      valid: false,
      error: 'Invalid BNB transaction hash format (expected 0x + 64 hex characters).',
      txHash: cleanHash,
      chainId: 0,
      from: '',
      to: null,
      valueWei: '0',
      valueBnb: 0,
      blockNumber: 0,
      latestBlock: 0,
      confirmations: 0,
      gasUsed: '0',
      effectiveGasPrice: '0',
      gasFeeBnb: 0,
      contractAddress: null,
      input: '0x',
      logs: [],
    };
  }

  try {
    const chainHex = await rpcCall(rpcUrl, 'eth_chainId', []);
    const actualChainId = Number(BigInt(chainHex || '0x0'));
    if (actualChainId !== expectedChainId) {
      return {
        valid: false,
        error: `Connected RPC is on Chain ID ${actualChainId}, expected BNB Smart Chain Mainnet (${expectedChainId}).`,
        txHash: cleanHash,
        chainId: actualChainId,
        from: '',
        to: null,
        valueWei: '0',
        valueBnb: 0,
        blockNumber: 0,
        latestBlock: 0,
        confirmations: 0,
        gasUsed: '0',
        effectiveGasPrice: '0',
        gasFeeBnb: 0,
        contractAddress: null,
        input: '0x',
        logs: [],
      };
    }

    const [tx, receipt, latestBlockHex] = await Promise.all([
      rpcCall(rpcUrl, 'eth_getTransactionByHash', [cleanHash]),
      rpcCall(rpcUrl, 'eth_getTransactionReceipt', [cleanHash]),
      rpcCall(rpcUrl, 'eth_blockNumber', []),
    ]);

    if (!tx) {
      return {
        valid: false,
        error: 'Transaction hash not found on BNB Smart Chain Mainnet.',
        txHash: cleanHash,
        chainId: actualChainId,
        from: '',
        to: null,
        valueWei: '0',
        valueBnb: 0,
        blockNumber: 0,
        latestBlock: 0,
        confirmations: 0,
        gasUsed: '0',
        effectiveGasPrice: '0',
        gasFeeBnb: 0,
        contractAddress: null,
        input: '0x',
        logs: [],
      };
    }

    if (!receipt || !receipt.blockNumber) {
      return {
        valid: false,
        error: 'Transaction is still pending confirmation on BNB Smart Chain. Wait a few seconds and retry.',
        txHash: cleanHash,
        chainId: actualChainId,
        from: normalizeAddress(tx.from),
        to: tx.to ? normalizeAddress(tx.to) : null,
        valueWei: BigInt(tx.value || '0x0').toString(),
        valueBnb: weiToBnb(BigInt(tx.value || '0x0')),
        blockNumber: 0,
        latestBlock: Number(BigInt(latestBlockHex || '0x0')),
        confirmations: 0,
        gasUsed: '0',
        effectiveGasPrice: '0',
        gasFeeBnb: 0,
        contractAddress: null,
        input: String(tx.input || '0x'),
        logs: [],
      };
    }

    const txBlock = Number(BigInt(receipt.blockNumber));
    const latestBlock = Number(BigInt(latestBlockHex || receipt.blockNumber));
    const confirmations = Math.max(1, latestBlock - txBlock + 1);
    const valueWeiBig = BigInt(tx.value || '0x0');
    const valueBnb = weiToBnb(valueWeiBig);
    const gasUsedBig = BigInt(receipt.gasUsed || '0x0');
    const gasPriceBig = BigInt(receipt.effectiveGasPrice || tx.gasPrice || '0x0');
    const gasFeeBnb = weiToBnb(gasUsedBig * gasPriceBig);
    const actualFrom = normalizeAddress(tx.from || receipt.from || '');
    const actualTo = tx.to ? normalizeAddress(tx.to) : null;
    const contractAddress = receipt.contractAddress ? normalizeAddress(receipt.contractAddress) : null;

    const baseResult: VerifiedBnbTxResult = {
      valid: false,
      txHash: cleanHash,
      chainId: actualChainId,
      from: actualFrom,
      to: actualTo,
      valueWei: valueWeiBig.toString(),
      valueBnb,
      blockNumber: txBlock,
      latestBlock,
      confirmations,
      gasUsed: gasUsedBig.toString(),
      effectiveGasPrice: gasPriceBig.toString(),
      gasFeeBnb,
      contractAddress,
      input: String(tx.input || '0x'),
      logs: Array.isArray(receipt.logs) ? receipt.logs : [],
    };

    if (receipt.status !== '0x1') {
      return {
        ...baseResult,
        error: 'On-chain transaction reverted or failed (receipt status 0x0).',
      };
    }

    if (confirmations < requiredConfirmations) {
      return {
        ...baseResult,
        error: `Transaction has ${confirmations} confirmation(s); ${requiredConfirmations} required on BSC Mainnet.`,
      };
    }

    if (expectedFrom && isValidEvmAddress(expectedFrom)) {
      if (actualFrom !== normalizeAddress(expectedFrom)) {
        return {
          ...baseResult,
          error: `Sender address mismatch. Expected ${expectedFrom}, found ${actualFrom}.`,
        };
      }
    }

    const recipients = [
      ...(expectedTo && isValidEvmAddress(expectedTo) ? [normalizeAddress(expectedTo)] : []),
      ...((allowedRecipients || []).filter((a) => isValidEvmAddress(a)).map(normalizeAddress)),
    ];

    if (!requireContractCreation && recipients.length > 0) {
      if (!actualTo || !recipients.includes(actualTo)) {
        return {
          ...baseResult,
          error: `Transaction recipient mismatch. Expected ${recipients.join(' or ')}, got ${actualTo || 'contract creation'}.`,
        };
      }
    }

    if (requireContractCreation) {
      if (!contractAddress || !isValidEvmAddress(contractAddress)) {
        return {
          ...baseResult,
          error: 'Transaction did not deploy a smart contract (no contractAddress in receipt).',
        };
      }
      const code = await rpcCall(rpcUrl, 'eth_getCode', [contractAddress, 'latest']);
      if (!code || code === '0x' || code.length <= 2) {
        return {
          ...baseResult,
          error: 'Deployed contract bytecode was not found at receipt contractAddress.',
        };
      }
    }

    if (minValueBnb > 0) {
      const minWei = bnbToWei(minValueBnb);
      // Allow tiny 10 wei tolerance for decimal representation rounding
      if (valueWeiBig + 10n < minWei) {
        return {
          ...baseResult,
          error: `On-chain value ${valueBnb} BNB is lower than required ${minValueBnb} BNB.`,
        };
      }
    }

    return {
      ...baseResult,
      valid: true,
    };
  } catch (err: any) {
    return {
      valid: false,
      error: err?.message || 'Failed to verify transaction on BNB Smart Chain RPC.',
      txHash: cleanHash,
      chainId: 0,
      from: '',
      to: null,
      valueWei: '0',
      valueBnb: 0,
      blockNumber: 0,
      latestBlock: 0,
      confirmations: 0,
      gasUsed: '0',
      effectiveGasPrice: '0',
      gasFeeBnb: 0,
      contractAddress: null,
      input: '0x',
      logs: [],
    };
  }
}

export function checkErc20TransferInLogs(
  logs: any[],
  tokenAddress: string,
  expectedTo: string
): bigint {
  const normToken = normalizeAddress(tokenAddress);
  const normToTopic = '0x' + normalizeAddress(expectedTo).slice(2).padStart(64, '0');
  let total = 0n;
  for (const log of logs || []) {
    if (normalizeAddress(log.address) !== normToken) continue;
    const topics: string[] = Array.isArray(log.topics) ? log.topics : [];
    if (topics.length >= 3 && String(topics[0]).toLowerCase() === TRANSFER_EVENT_TOPIC) {
      if (String(topics[2]).toLowerCase() === normToTopic) {
        try {
          total += BigInt(log.data || '0x0');
        } catch {}
      }
    }
  }
  return total;
}

export function checkWbnbDepositInLogs(logs: any[]): bigint {
  const wbnbNorm = normalizeAddress(WBNB_ADDRESS);
  let total = 0n;
  for (const log of logs || []) {
    if (normalizeAddress(log.address) !== wbnbNorm) continue;
    const topics: string[] = Array.isArray(log.topics) ? log.topics : [];
    if (topics.length >= 1 && String(topics[0]).toLowerCase() === WBNB_DEPOSIT_TOPIC) {
      try {
        total += BigInt(log.data || '0x0');
      } catch {}
    }
  }
  return total;
}

export function checkWbnbWithdrawalInLogs(logs: any[]): bigint {
  const wbnbNorm = normalizeAddress(WBNB_ADDRESS);
  let total = 0n;
  for (const log of logs || []) {
    if (normalizeAddress(log.address) !== wbnbNorm) continue;
    const topics: string[] = Array.isArray(log.topics) ? log.topics : [];
    if (topics.length >= 1 && String(topics[0]).toLowerCase() === WBNB_WITHDRAWAL_TOPIC) {
      try {
        total += BigInt(log.data || '0x0');
      } catch {}
    }
  }
  return total;
}

export async function introspectBep20Contract(
  rpcUrl: string,
  contractAddress: string
): Promise<{
  exists: boolean;
  isContract: boolean;
  name?: string;
  symbol?: string;
  decimals?: number;
  totalSupplyFormatted?: string;
  error?: string;
}> {
  if (!isValidEvmAddress(contractAddress)) {
    return { exists: false, isContract: false, error: 'Invalid BEP-20 contract address.' };
  }
  try {
    const code = await rpcCall(rpcUrl, 'eth_getCode', [contractAddress, 'latest']);
    if (!code || code === '0x' || code.length <= 2) {
      return {
        exists: false,
        isContract: false,
        error: 'No smart contract bytecode exists at this address on BNB Smart Chain Mainnet.',
      };
    }

    const callView = async (fnName: 'name' | 'symbol' | 'decimals' | 'totalSupply') => {
      const data = encodeFunctionData({ abi: ERC20_VIEW_ABI, functionName: fnName });
      const raw = await rpcCall(rpcUrl, 'eth_call', [{ to: contractAddress, data }, 'latest']);
      return decodeFunctionResult({ abi: ERC20_VIEW_ABI, functionName: fnName, data: raw });
    };

    const [name, symbol, decimalsRaw, totalSupplyRaw] = await Promise.all([
      callView('name').catch(() => ''),
      callView('symbol').catch(() => ''),
      callView('decimals').catch(() => 18),
      callView('totalSupply').catch(() => 0n),
    ]);

    const decimals = Number(decimalsRaw ?? 18);
    const totalSupplyFormatted = formatUnits(BigInt(totalSupplyRaw || 0), decimals);

    return {
      exists: true,
      isContract: Boolean(symbol || name),
      name: String(name || ''),
      symbol: String(symbol || ''),
      decimals,
      totalSupplyFormatted,
    };
  } catch (err: any) {
    return {
      exists: false,
      isContract: false,
      error: err?.message || 'Contract verification failed.',
    };
  }
}

export async function fetchOnChainBnbBalance(rpcUrl: string, address: string): Promise<number> {
  if (!isValidEvmAddress(address)) return 0;
  const hex = await rpcCall(rpcUrl, 'eth_getBalance', [address, 'latest']);
  return weiToBnb(BigInt(hex || '0x0'));
}

export async function quotePancakeSwapBnbToToken(
  rpcUrl: string,
  tokenAddress: string,
  bnbAmount: number,
  tokenDecimals: number = 18,
  slippagePct: number = 2
): Promise<{
  ok: boolean;
  estimatedTokens: number;
  minTokensOut: number;
  minTokensSlippage2Pct: number;
  slippagePct: number;
  priceImpactPct: number;
  path: string[];
  error?: string;
}> {
  const q = await quotePancakeSwapTokenToToken(
    rpcUrl,
    NATIVE_BNB_CONTRACT,
    tokenAddress,
    bnbAmount,
    18,
    tokenDecimals,
    slippagePct
  );
  return {
    ok: q.ok,
    estimatedTokens: q.estimatedOut,
    minTokensOut: q.minOut,
    minTokensSlippage2Pct: q.ok ? Math.round(q.estimatedOut * 0.98 * 1e6) / 1e6 : 0,
    slippagePct: q.slippagePct,
    priceImpactPct: q.priceImpactPct,
    path: q.path,
    error: q.error,
  };
}

export async function quotePancakeSwapTokenToBnb(
  rpcUrl: string,
  tokenAddress: string,
  tokenAmount: number,
  tokenDecimals: number = 18,
  slippagePct: number = 2
): Promise<{
  ok: boolean;
  estimatedBnb: number;
  minBnbOut: number;
  slippagePct: number;
  priceImpactPct: number;
  path: string[];
  routeLabel?: string;
  error?: string;
}> {
  const q = await quotePancakeSwapTokenToToken(
    rpcUrl,
    tokenAddress,
    NATIVE_BNB_CONTRACT,
    tokenAmount,
    tokenDecimals,
    18,
    slippagePct
  );
  return {
    ok: q.ok,
    estimatedBnb: roundBnb(q.estimatedOut),
    minBnbOut: roundBnb(q.minOut),
    slippagePct: q.slippagePct,
    priceImpactPct: q.priceImpactPct,
    path: q.path,
    routeLabel: q.routeLabel,
    error: q.error,
  };
}

export async function fetchPancakePairLiquidity(
  rpcUrl: string,
  tokenAddress: string,
  tokenDecimals: number = 18,
  bnbUsd: number = 0
): Promise<{
  hasPool: boolean;
  pairAddress: string | null;
  reserveBnb: number;
  reserveTokens: number;
  liquidityUsd: number;
}> {
  if (!isValidEvmAddress(tokenAddress)) {
    return { hasPool: false, pairAddress: null, reserveBnb: 0, reserveTokens: 0, liquidityUsd: 0 };
  }
  if (normalizeAddress(tokenAddress) === normalizeAddress(WBNB_ADDRESS)) {
    return {
      hasPool: true,
      pairAddress: WBNB_ADDRESS.toLowerCase(),
      reserveBnb: 0,
      reserveTokens: 0,
      liquidityUsd: 0,
    };
  }
  try {
    const getPairData = encodeFunctionData({
      abi: PANCAKE_FACTORY_ABI,
      functionName: 'getPair',
      args: [WBNB_ADDRESS as `0x${string}`, tokenAddress as `0x${string}`],
    });
    const rawPair = await rpcCall(rpcUrl, 'eth_call', [{ to: PANCAKESWAP_V2_FACTORY, data: getPairData }, 'latest']);
    const pairAddress = String(
      decodeFunctionResult({
        abi: PANCAKE_FACTORY_ABI,
        functionName: 'getPair',
        data: rawPair,
      })
    ).toLowerCase();

    if (!isValidEvmAddress(pairAddress)) {
      return { hasPool: false, pairAddress: null, reserveBnb: 0, reserveTokens: 0, liquidityUsd: 0 };
    }

    const token0Data = encodeFunctionData({ abi: PANCAKE_PAIR_ABI, functionName: 'token0' });
    const reservesData = encodeFunctionData({ abi: PANCAKE_PAIR_ABI, functionName: 'getReserves' });

    const [rawToken0, rawReserves] = await Promise.all([
      rpcCall(rpcUrl, 'eth_call', [{ to: pairAddress, data: token0Data }, 'latest']),
      rpcCall(rpcUrl, 'eth_call', [{ to: pairAddress, data: reservesData }, 'latest']),
    ]);

    const token0 = String(decodeFunctionResult({ abi: PANCAKE_PAIR_ABI, functionName: 'token0', data: rawToken0 })).toLowerCase();
    const reserves = decodeFunctionResult({
      abi: PANCAKE_PAIR_ABI,
      functionName: 'getReserves',
      data: rawReserves,
    }) as [bigint, bigint, number];

    const isWbnbToken0 = token0 === WBNB_ADDRESS.toLowerCase();
    const wbnbReserveWei = isWbnbToken0 ? reserves[0] : reserves[1];
    const tokenReserveWei = isWbnbToken0 ? reserves[1] : reserves[0];

    const reserveBnb = weiToBnb(wbnbReserveWei);
    const reserveTokens = Math.round(Number(formatUnits(tokenReserveWei, tokenDecimals)) * 1e4) / 1e4;
    const liquidityUsd = bnbUsd > 0 ? Math.round(reserveBnb * 2 * bnbUsd * 100) / 100 : 0;

    return {
      hasPool: reserveBnb > 0 && reserveTokens > 0,
      pairAddress,
      reserveBnb,
      reserveTokens,
      liquidityUsd,
    };
  } catch {
    return { hasPool: false, pairAddress: null, reserveBnb: 0, reserveTokens: 0, liquidityUsd: 0 };
  }
}

let cachedGasSnapshot: {
  fetchedAt: number;
  data: { gasPriceGwei: number; stdTransferBnb: number; deployEstimateBnb: number; swapEstimateBnb: number };
} | null = null;

export async function estimateGasPriceGwei(rpcUrl: string): Promise<{ gasPriceGwei: number; stdTransferBnb: number; deployEstimateBnb: number; swapEstimateBnb: number }> {
  const now = Date.now();
  if (cachedGasSnapshot && now - cachedGasSnapshot.fetchedAt < 25_000) {
    return cachedGasSnapshot.data;
  }
  try {
    const hex = await rpcCall(rpcUrl, 'eth_gasPrice', [], 2500);
    const gasPriceWei = BigInt(hex || '0x3b9aca00');
    const gwei = Math.round((Number(gasPriceWei) / 1e9) * 1000) / 1000;
    const data = {
      gasPriceGwei: gwei,
      stdTransferBnb: weiToBnb(gasPriceWei * 21000n),
      swapEstimateBnb: weiToBnb(gasPriceWei * 165000n),
      deployEstimateBnb: weiToBnb(gasPriceWei * 950000n),
    };
    cachedGasSnapshot = { fetchedAt: now, data };
    return data;
  } catch {
    return cachedGasSnapshot?.data || {
      gasPriceGwei: 1.0,
      stdTransferBnb: 0.000021,
      swapEstimateBnb: 0.000165,
      deployEstimateBnb: 0.00095,
    };
  }
}

let cachedMarketSnapshot: { fetchedAt: number; bnbUsd: number; bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }> } | null = null;
let inflightMarketPriceFetch: Promise<{
  source: 'live' | 'cached' | 'unavailable';
  marketDataUnavailable?: boolean;
  bnbUsd: number;
  bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }>;
  error?: string;
}> | null = null;

const COINGECKO_ID_MAP: Record<string, string> = {
  BNB: 'binancecoin',
  WBNB: 'wbnb',
  USDT: 'tether',
  USDC: 'usd-coin',
  FDUSD: 'first-digital-usd',
  CAKE: 'pancakeswap-token',
  BTCB: 'bitcoin',
  ETH: 'ethereum',
  LINK: 'chainlink',
  XRP: 'ripple',
  DOGE: 'dogecoin',
  TWT: 'trust-wallet-token',
  ADA: 'cardano',
  DOT: 'polkadot',
  UNI: 'uniswap',
  AVAX: 'avalanche-2',
  LTC: 'litecoin',
  TRX: 'tron',
  BCH: 'bitcoin-cash',
  BUSD: 'binance-usd',
};

export async function fetchLiveMarketPrices(rpcUrl?: string): Promise<{
  source: 'live' | 'cached' | 'unavailable';
  marketDataUnavailable?: boolean;
  bnbUsd: number;
  bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }>;
  error?: string;
}> {
  const now = Date.now();
  if (cachedMarketSnapshot && now - cachedMarketSnapshot.fetchedAt < 60_000) {
    return {
      source: 'live',
      marketDataUnavailable: false,
      bnbUsd: cachedMarketSnapshot.bnbUsd,
      bySymbol: cachedMarketSnapshot.bySymbol,
    };
  }
  if (inflightMarketPriceFetch) return inflightMarketPriceFetch;

  inflightMarketPriceFetch = (async () => {
    // Provider 1: Keyless Public CoinGecko v3 API
    {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3000);
      try {
        const ids = Array.from(new Set(Object.values(COINGECKO_ID_MAP))).join(',');
        const res = await fetch(
          `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const json: any = await res.json();
          const bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }> = {};
          for (const [sym, cgId] of Object.entries(COINGECKO_ID_MAP)) {
            const entry = json?.[cgId];
            if (entry && Number(entry.usd) > 0) {
              bySymbol[sym] = {
                usd: Number(entry.usd),
                change24h: Number(entry.usd_24h_change || 0),
                volume24h: Number(entry.usd_24h_vol || 0),
                marketCap: Number(entry.usd_market_cap || 0),
              };
            }
          }
          const bnbUsd = bySymbol.BNB?.usd || bySymbol.WBNB?.usd || 0;
          if (Object.keys(bySymbol).length > 0 && bnbUsd > 0) {
            cachedMarketSnapshot = { fetchedAt: Date.now(), bnbUsd, bySymbol };
            return { source: 'live' as const, marketDataUnavailable: false, bnbUsd, bySymbol };
          }
        }
      } catch {} finally {
        clearTimeout(t);
      }
    }

    // Provider 2: Keyless Public Binance 24hr Ticker API
    {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 2800);
      try {
        const binancePairs = [
          'BNBUSDT',
          'BTCUSDT',
          'ETHUSDT',
          'CAKEUSDT',
          'LINKUSDT',
          'XRPUSDT',
          'DOGEUSDT',
          'TWTUSDT',
          'ADAUSDT',
          'DOTUSDT',
          'UNIUSDT',
          'AVAXUSDT',
          'LTCUSDT',
          'TRXUSDT',
          'BCHUSDT',
          'USDCUSDT',
          'FDUSDUSDT',
        ];
        const res = await fetch(
          `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(binancePairs))}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const rows: any[] = await res.json();
          const bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }> = {};
          for (const r of rows || []) {
            const pair = String(r.symbol || '');
            const base = pair.replace(/USDT$/, '');
            const mappedSym = base === 'BTC' ? 'BTCB' : base;
            bySymbol[mappedSym] = {
              usd: Number(r.lastPrice || 0),
              change24h: Number(r.priceChangePercent || 0),
              volume24h: Number(r.quoteVolume || 0),
              marketCap: 0,
            };
          }
          if (bySymbol.BNB && bySymbol.BNB.usd > 0) {
            bySymbol.WBNB = { ...bySymbol.BNB };
            bySymbol.USDT = { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 };
            cachedMarketSnapshot = { fetchedAt: Date.now(), bnbUsd: bySymbol.BNB.usd, bySymbol };
            return { source: 'live' as const, marketDataUnavailable: false, bnbUsd: bySymbol.BNB.usd, bySymbol };
          }
        }
      } catch {} finally {
        clearTimeout(t);
      }
    }

    // Provider 3: Keyless Public DexScreener BSC DEX Pool API
    {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3000);
      try {
        const trackedAddrs = [
          WBNB_ADDRESS,
          '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', // CAKE
          '0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c', // BTCB
          '0x2170Ed0880ac9A755fd29B2688956BD959F933F8', // ETH
          '0x4B0F1812e5Df2A09796481Ff14017e6005508003', // TWT
          '0xF8A0BF9cF54Bb92F17374d9e9A321e6a111a51bD', // LINK
        ].join(',');
        const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${trackedAddrs}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const json: any = await res.json();
          const pairs: any[] = Array.isArray(json?.pairs) ? json.pairs : [];
          const bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }> = {};
          const bestLiqBySym: Record<string, number> = {};
          for (const p of pairs) {
            if (String(p?.chainId || '').toLowerCase() !== 'bsc') continue;
            const sym = String(p?.baseToken?.symbol || '').toUpperCase();
            const usd = Number(p?.priceUsd || 0);
            const liq = Number(p?.liquidity?.usd || 0);
            if (!sym || usd <= 0) continue;
            if (!bestLiqBySym[sym] || liq > bestLiqBySym[sym]) {
              bestLiqBySym[sym] = liq;
              bySymbol[sym] = {
                usd,
                change24h: Number(p?.priceChange?.h24 || 0),
                volume24h: Number(p?.volume?.h24 || 0),
                marketCap: Number(p?.marketCap || p?.fdv || 0),
              };
            }
          }
          const bnbUsd = bySymbol.WBNB?.usd || bySymbol.BNB?.usd || 0;
          if (bnbUsd > 0) {
            bySymbol.BNB = bySymbol.WBNB || { usd: bnbUsd, change24h: 0, volume24h: 0, marketCap: 0 };
            bySymbol.WBNB = bySymbol.BNB;
            bySymbol.USDT = { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 };
            bySymbol.USDC = { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 };
            bySymbol.FDUSD = { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 };
            cachedMarketSnapshot = { fetchedAt: Date.now(), bnbUsd, bySymbol };
            return { source: 'live' as const, marketDataUnavailable: false, bnbUsd, bySymbol };
          }
        }
      } catch {} finally {
        clearTimeout(t);
      }
    }

    // Provider 4: Direct On-Chain PancakeSwap V2 WBNB/USDT Spot Oracle (zero external API required)
    try {
      const targetRpc = isValidSafeRpcUrl(rpcUrl) ? String(rpcUrl) : DEFAULT_BNB_RPC_URL;
      const wbnbUsdtData = encodeFunctionData({
        abi: PANCAKE_ROUTER_ABI,
        functionName: 'getAmountsOut',
        args: [parseUnits('1', 18), [WBNB_ADDRESS as `0x${string}`, USDT_BSC_ADDRESS as `0x${string}`]],
      });
      const rawOut = await rpcCall(targetRpc, 'eth_call', [{ to: PANCAKESWAP_V2_ROUTER, data: wbnbUsdtData }, 'latest'], 2800);
      const amounts = decodeFunctionResult({
        abi: PANCAKE_ROUTER_ABI,
        functionName: 'getAmountsOut',
        data: rawOut,
      }) as bigint[];
      const bnbUsd = Math.round(Number(formatUnits(amounts[1] || 0n, 18)) * 100) / 100;
      if (bnbUsd > 0) {
        const bySymbol: Record<string, { usd: number; change24h: number; volume24h: number; marketCap: number }> = {
          BNB: { usd: bnbUsd, change24h: 0, volume24h: 0, marketCap: 0 },
          WBNB: { usd: bnbUsd, change24h: 0, volume24h: 0, marketCap: 0 },
          USDT: { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 },
          USDC: { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 },
          FDUSD: { usd: 1, change24h: 0, volume24h: 0, marketCap: 0 },
        };
        cachedMarketSnapshot = { fetchedAt: Date.now(), bnbUsd, bySymbol };
        return { source: 'live' as const, marketDataUnavailable: false, bnbUsd, bySymbol };
      }
    } catch {}

    if (cachedMarketSnapshot && Date.now() - cachedMarketSnapshot.fetchedAt < 300_000) {
      return {
        source: 'cached' as const,
        marketDataUnavailable: false,
        bnbUsd: cachedMarketSnapshot.bnbUsd,
        bySymbol: cachedMarketSnapshot.bySymbol,
      };
    }

    return {
      source: 'unavailable' as const,
      marketDataUnavailable: true,
      bnbUsd: 0,
      bySymbol: {},
      error: 'Live BNB Smart Chain market feeds are temporarily unavailable. Please retry in a moment.',
    };
  })().finally(() => {
    inflightMarketPriceFetch = null;
  });

  return inflightMarketPriceFetch;
}

export function createBscPublicClient(rpcUrl?: string) {
  return createPublicClient({
    chain: bsc,
    transport: http(isValidSafeRpcUrl(rpcUrl) ? rpcUrl : DEFAULT_BNB_RPC_URL),
  });
}

export function buildTokenUnits(amount: string | number, decimals: number): bigint {
  return parseUnits(String(amount || '0'), decimals);
}

export async function readErc20BalanceRpc(
  rpcUrl: string,
  tokenAddress: string,
  ownerAddress: string,
  decimals: number = 18
): Promise<number> {
  if (!isValidEvmAddress(tokenAddress) || !isValidEvmAddress(ownerAddress)) return 0;
  try {
    const data = encodeFunctionData({
      abi: ERC20_VIEW_ABI,
      functionName: 'balanceOf',
      args: [ownerAddress as `0x${string}`],
    });
    const raw = await rpcCall(rpcUrl, 'eth_call', [{ to: tokenAddress, data }, 'latest']);
    const val = decodeFunctionResult({
      abi: ERC20_VIEW_ABI,
      functionName: 'balanceOf',
      data: raw,
    }) as bigint;
    const formatted = Number(formatUnits(val, Math.min(18, Math.max(0, Number(decimals || 18)))));
    return Number.isFinite(formatted) ? Math.round(formatted * 1e6) / 1e6 : 0;
  } catch {
    return 0;
  }
}

export async function fetchWalletBalancesBatch(
  rpcUrl: string,
  walletAddress: string,
  tokens: Array<{ id: string; contract_address: string; symbol: string; decimals?: number; price_bnb?: number; price_usd?: number }>
): Promise<Array<{ tokenId: string; contractAddress: string; symbol: string; decimals: number; balance: number; bnbValue: number; usdValue: number }>> {
  if (!isValidEvmAddress(walletAddress)) return [];

  const uniqueTokens = new Map<string, { id: string; contract_address: string; symbol: string; decimals: number; price_bnb: number; price_usd: number }>();
  for (const t of tokens) {
    const ca = String(t.contract_address || '').trim().toLowerCase();
    if (isValidEvmAddress(ca) && !uniqueTokens.has(ca)) {
      uniqueTokens.set(ca, {
        id: String(t.id || ca),
        contract_address: ca,
        symbol: String(t.symbol || 'TOKEN').toUpperCase(),
        decimals: Number(t.decimals ?? 18),
        price_bnb: Number(t.price_bnb || 0),
        price_usd: Number(t.price_usd || 0),
      });
    }
  }

  const tokenList = Array.from(uniqueTokens.values()).slice(0, 40);
  const bnbPriceUsd = tokens.find((t) => String(t.symbol).toUpperCase() === 'WBNB')?.price_usd || 0;

  // Single Multicall3 aggregate3 RPC round-trip for Native BNB + all BEP-20 balances
  let nativeBnb = 0;
  let tokenBalanceValues: number[] | null = null;

  try {
    const ethBalCalldata = encodeFunctionData({
      abi: MULTICALL3_ABI,
      functionName: 'getEthBalance',
      args: [walletAddress as `0x${string}`],
    });
    const calls = [
      { target: BSC_MULTICALL3 as `0x${string}`, allowFailure: true, callData: ethBalCalldata },
      ...tokenList.map((t) => ({
        target: t.contract_address as `0x${string}`,
        allowFailure: true,
        callData: encodeFunctionData({
          abi: ERC20_VIEW_ABI,
          functionName: 'balanceOf',
          args: [walletAddress as `0x${string}`],
        }),
      })),
    ];

    const multiData = encodeFunctionData({
      abi: MULTICALL3_ABI,
      functionName: 'aggregate3',
      args: [calls],
    });
    const rawMulti = await rpcCall(
      rpcUrl,
      'eth_call',
      [{ to: BSC_MULTICALL3, data: multiData }, 'latest'],
      3500
    );
    const decoded = decodeFunctionResult({
      abi: MULTICALL3_ABI,
      functionName: 'aggregate3',
      data: rawMulti,
    }) as Array<{ success: boolean; returnData: `0x${string}` }>;

    if (Array.isArray(decoded) && decoded.length === calls.length) {
      if (decoded[0].success && decoded[0].returnData && decoded[0].returnData !== '0x') {
        const weiVal = decodeFunctionResult({
          abi: MULTICALL3_ABI,
          functionName: 'getEthBalance',
          data: decoded[0].returnData,
        }) as bigint;
        nativeBnb = weiToBnb(weiVal);
      }
      tokenBalanceValues = tokenList.map((t, idx) => {
        const item = decoded[idx + 1];
        if (!item?.success || !item.returnData || item.returnData === '0x') return 0;
        try {
          const val = decodeFunctionResult({
            abi: ERC20_VIEW_ABI,
            functionName: 'balanceOf',
            data: item.returnData,
          }) as bigint;
          const safeDec = Math.min(18, Math.max(0, Number(t.decimals || 18)));
          const formatted = Number(formatUnits(val, safeDec));
          return Number.isFinite(formatted) ? Math.round(formatted * 1e6) / 1e6 : 0;
        } catch {
          return 0;
        }
      });
    }
  } catch {
    tokenBalanceValues = null;
  }

  // Fallback to single JSON-RPC batch call if Multicall3 fails
  if (!tokenBalanceValues) {
    const batchReqs = [
      { method: 'eth_getBalance', params: [walletAddress, 'latest'] },
      ...tokenList.map((t) => ({
        method: 'eth_call',
        params: [
          {
            to: t.contract_address,
            data: encodeFunctionData({
              abi: ERC20_VIEW_ABI,
              functionName: 'balanceOf',
              args: [walletAddress as `0x${string}`],
            }),
          },
          'latest',
        ],
      })),
    ];
    const batchRes = await rpcBatchCall(rpcUrl, batchReqs, 4000).catch(() => []);
    if (batchRes[0]?.ok && batchRes[0].result) {
      try {
        nativeBnb = weiToBnb(BigInt(batchRes[0].result || '0x0'));
      } catch {}
    } else {
      nativeBnb = await fetchOnChainBnbBalance(rpcUrl, walletAddress).catch(() => 0);
    }
    tokenBalanceValues = tokenList.map((t, idx) => {
      const entry = batchRes[idx + 1];
      if (!entry?.ok || !entry.result || entry.result === '0x') return 0;
      try {
        const val = decodeFunctionResult({
          abi: ERC20_VIEW_ABI,
          functionName: 'balanceOf',
          data: entry.result,
        }) as bigint;
        const safeDec = Math.min(18, Math.max(0, Number(t.decimals || 18)));
        const formatted = Number(formatUnits(val, safeDec));
        return Number.isFinite(formatted) ? Math.round(formatted * 1e6) / 1e6 : 0;
      } catch {
        return 0;
      }
    });
  }

  const tokenBalances = tokenList.map((t, idx) => {
    const bal = tokenBalanceValues ? tokenBalanceValues[idx] || 0 : 0;
    return {
      tokenId: t.id,
      contractAddress: t.contract_address,
      symbol: t.symbol,
      decimals: t.decimals,
      balance: bal,
      bnbValue: roundBnb(bal * t.price_bnb),
      usdValue: Math.round(bal * t.price_usd * 100) / 100,
    };
  });

  return [
    {
      tokenId: 'tok_bnb_native_coin',
      contractAddress: NATIVE_BNB_CONTRACT,
      symbol: 'BNB',
      decimals: 18,
      balance: nativeBnb,
      bnbValue: nativeBnb,
      usdValue: Math.round(nativeBnb * Number(bnbPriceUsd || 0) * 100) / 100,
    },
    ...tokenBalances,
  ];
}

export async function quotePancakeSwapTokenToToken(
  rpcUrl: string,
  fromAddress: string,
  toAddress: string,
  amountIn: number,
  fromDecimals: number = 18,
  toDecimals: number = 18,
  slippagePct: number = 2
): Promise<{
  ok: boolean;
  estimatedOut: number;
  minOut: number;
  slippagePct: number;
  priceImpactPct: number;
  path: string[];
  routeLabel: string;
  error?: string;
}> {
  const cleanSlippage = Math.min(15, Math.max(0.1, Number.isFinite(Number(slippagePct)) ? Number(slippagePct) : 2));
  const normFrom = normalizeAddress(fromAddress);
  const normTo = normalizeAddress(toAddress);
  const wbnbNorm = normalizeAddress(WBNB_ADDRESS);
  const usdtNorm = normalizeAddress(USDT_BSC_ADDRESS);
  const usdcNorm = normalizeAddress(USDC_BSC_ADDRESS);
  const fdusdNorm = normalizeAddress(FDUSD_BSC_ADDRESS);

  const NATIVE_SENTINEL = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
  const isFromNative = normFrom === NATIVE_BNB_CONTRACT || normFrom === NATIVE_SENTINEL;
  const isToNative = normTo === NATIVE_BNB_CONTRACT || normTo === NATIVE_SENTINEL;
  const effFrom = isFromNative ? wbnbNorm : normFrom;
  const effTo = isToNative ? wbnbNorm : normTo;

  if (!isValidEvmAddress(effFrom) || !isValidEvmAddress(effTo) || !Number.isFinite(amountIn) || amountIn <= 0) {
    return {
      ok: false,
      estimatedOut: 0,
      minOut: 0,
      slippagePct: cleanSlippage,
      priceImpactPct: 0,
      path: [],
      routeLabel: 'Unavailable',
      error: 'Enter a valid token amount greater than 0.',
    };
  }

  // Direct Native BNB <-> WBNB wrap / unwrap (1:1 via WBNB contract)
  if (effFrom === effTo) {
    const actionLabel = isFromNative ? 'Wrap BNB -> WBNB (1:1)' : 'Unwrap WBNB -> Native BNB (1:1)';
    return {
      ok: true,
      estimatedOut: amountIn,
      minOut: amountIn,
      slippagePct: 0,
      priceImpactPct: 0,
      path: [wbnbNorm],
      routeLabel: actionLabel,
    };
  }

  const safeFromDec = Number.isFinite(Number(fromDecimals)) ? Math.min(36, Math.max(0, Math.floor(Number(fromDecimals)))) : 18;
  const safeToDec = Number.isFinite(Number(toDecimals)) ? Math.min(36, Math.max(0, Math.floor(Number(toDecimals)))) : 18;
  const cleanAmtStr = toSafeDecimalString(amountIn, safeFromDec);
  const amountInWei = parseUnits(cleanAmtStr, safeFromDec);
  if (amountInWei <= 0n) {
    return {
      ok: false,
      estimatedOut: 0,
      minOut: 0,
      slippagePct: cleanSlippage,
      priceImpactPct: 0,
      path: [],
      routeLabel: 'Amount Too Small',
      error: 'Swap amount rounds to 0 wei at token precision.',
    };
  }

  const candidatePaths: Array<{ path: `0x${string}`[]; label: string }> = [
    { path: [effFrom as `0x${string}`, effTo as `0x${string}`], label: 'PancakeSwap V2 Direct' },
  ];

  // Bridge hops via WBNB, USDT, USDC, and FDUSD (including Token -> USDT -> WBNB to buy native BNB)
  if (effFrom !== wbnbNorm && effTo !== wbnbNorm) {
    candidatePaths.push({
      path: [effFrom as `0x${string}`, WBNB_ADDRESS as `0x${string}`, effTo as `0x${string}`],
      label: 'PancakeSwap V2 (via WBNB)',
    });
  }
  if (effFrom !== usdtNorm && effTo !== usdtNorm) {
    candidatePaths.push({
      path: [effFrom as `0x${string}`, USDT_BSC_ADDRESS as `0x${string}`, effTo as `0x${string}`],
      label: 'PancakeSwap V2 (via USDT)',
    });
  }
  if (effFrom !== usdcNorm && effTo !== usdcNorm) {
    candidatePaths.push({
      path: [effFrom as `0x${string}`, USDC_BSC_ADDRESS as `0x${string}`, effTo as `0x${string}`],
      label: 'PancakeSwap V2 (via USDC)',
    });
  }
  if (effFrom !== fdusdNorm && effTo !== fdusdNorm) {
    candidatePaths.push({
      path: [effFrom as `0x${string}`, FDUSD_BSC_ADDRESS as `0x${string}`, effTo as `0x${string}`],
      label: 'PancakeSwap V2 (via FDUSD)',
    });
  }

  const batchReqs = candidatePaths.map((cand) => ({
    method: 'eth_call',
    params: [
      {
        to: PANCAKESWAP_V2_ROUTER,
        data: encodeFunctionData({
          abi: PANCAKE_ROUTER_ABI,
          functionName: 'getAmountsOut',
          args: [amountInWei, cand.path],
        }),
      },
      'latest',
    ],
  }));

  const batchResults = await rpcBatchCall(rpcUrl, batchReqs, 3500);

  let bestOutWei = 0n;
  let bestPath: string[] = [];
  let bestLabel = 'No DEX Pool Found';

  for (let i = 0; i < candidatePaths.length; i++) {
    const res = batchResults[i];
    if (!res?.ok || !res.result || res.result === '0x') continue;
    try {
      const amounts = decodeFunctionResult({
        abi: PANCAKE_ROUTER_ABI,
        functionName: 'getAmountsOut',
        data: res.result,
      }) as bigint[];
      const outWei = amounts[amounts.length - 1] || 0n;
      if (outWei > bestOutWei) {
        bestOutWei = outWei;
        bestPath = candidatePaths[i].path;
        bestLabel = candidatePaths[i].label;
      }
    } catch {}
  }

  if (bestOutWei <= 0n) {
    return {
      ok: false,
      estimatedOut: 0,
      minOut: 0,
      slippagePct: cleanSlippage,
      priceImpactPct: 0,
      path: [],
      routeLabel: 'No Active DEX Liquidity',
      error:
        isToNative
          ? 'No active PancakeSwap V2 liquidity route (Direct, USDT, USDC, or FDUSD bridge) was found to convert this token into BNB.'
          : 'No active PancakeSwap V2 liquidity pool was found across Direct, WBNB, USDT, USDC, or FDUSD routes for this pair.',
    };
  }

  const estimatedOut = Math.round(Number(formatUnits(bestOutWei, safeToDec)) * 1e6) / 1e6;
  let priceImpactPct = 0.25;
  try {
    const spotDiv = 25n;
    const spotInWei = amountInWei > spotDiv ? amountInWei / spotDiv : amountInWei;
    if (spotInWei > 0n && spotInWei < amountInWei) {
      const data = encodeFunctionData({
        abi: PANCAKE_ROUTER_ABI,
        functionName: 'getAmountsOut',
        args: [spotInWei, bestPath as `0x${string}`[]],
      });
      const raw = await rpcCall(rpcUrl, 'eth_call', [{ to: PANCAKESWAP_V2_ROUTER, data }, 'latest'], 2500);
      const amounts = decodeFunctionResult({
        abi: PANCAKE_ROUTER_ABI,
        functionName: 'getAmountsOut',
        data: raw,
      }) as bigint[];
      const spotOut = Number(formatUnits(amounts[amounts.length - 1] || 0n, safeToDec));
      const spotInNum = Number(formatUnits(spotInWei, safeFromDec));
      if (spotOut > 0 && spotInNum > 0) {
        const spotRate = spotOut / spotInNum;
        const execRate = estimatedOut / amountIn;
        const diffPct = ((spotRate - execRate) / spotRate) * 100;
        priceImpactPct = Math.round(Math.max(0.01, Math.min(49, diffPct)) * 100) / 100;
      }
    }
  } catch {}

  const minOut = Math.round(estimatedOut * (1 - cleanSlippage / 100) * 1e6) / 1e6;
  return {
    ok: estimatedOut > 0,
    estimatedOut,
    minOut,
    slippagePct: cleanSlippage,
    priceImpactPct,
    path: bestPath,
    routeLabel: bestLabel,
  };
}

export interface DiscoveredBep20Metadata {
  valid: boolean;
  isContract: boolean;
  contractAddress: string;
  name: string;
  symbol: string;
  decimals: number;
  totalSupplyFormatted: string;
  logoUrl: string | null;
  hasLiquidity: boolean;
  pairAddress: string | null;
  quoteTokenSymbol: 'WBNB' | 'USDT' | 'USDC' | 'FDUSD';
  liquidityBnb: number;
  liquidityUsd: number;
  derivedPriceBnb: number;
  derivedPriceUsd: number;
  routingPath: string[];
  riskFlags: string[];
  metadataSource: string;
  error?: string;
}

const discoveredContractCache = new Map<string, { fetchedAt: number; data: DiscoveredBep20Metadata }>();

export async function discoverBep20ContractFull(
  rpcUrl: string,
  contractAddress: string,
  bnbUsd: number = 0
): Promise<DiscoveredBep20Metadata> {
  const cleanAddr = String(contractAddress || '').trim();
  if (!isValidEvmAddress(cleanAddr)) {
    return {
      valid: false,
      isContract: false,
      contractAddress: cleanAddr,
      name: '',
      symbol: '',
      decimals: 18,
      totalSupplyFormatted: '0',
      logoUrl: null,
      hasLiquidity: false,
      pairAddress: null,
      quoteTokenSymbol: 'WBNB',
      liquidityBnb: 0,
      liquidityUsd: 0,
      derivedPriceBnb: 0,
      derivedPriceUsd: 0,
      routingPath: [],
      riskFlags: ['invalid_address'],
      metadataSource: 'bsc_rpc',
      error: 'Invalid BNB Smart Chain contract address format (expected 0x + 40 hex characters).',
    };
  }

  const normAddr = normalizeAddress(cleanAddr);
  const cachedDisc = discoveredContractCache.get(normAddr);
  if (cachedDisc && Date.now() - cachedDisc.fetchedAt < 60_000) {
    return cachedDisc.data;
  }

  const intro = await introspectBep20Contract(rpcUrl, cleanAddr);
  if (!intro.exists) {
    return {
      valid: false,
      isContract: false,
      contractAddress: normAddr,
      name: '',
      symbol: '',
      decimals: 18,
      totalSupplyFormatted: '0',
      logoUrl: null,
      hasLiquidity: false,
      pairAddress: null,
      quoteTokenSymbol: 'WBNB',
      liquidityBnb: 0,
      liquidityUsd: 0,
      derivedPriceBnb: 0,
      derivedPriceUsd: 0,
      routingPath: [],
      riskFlags: ['no_contract_bytecode'],
      metadataSource: 'bsc_rpc',
      error: intro.error || 'No smart contract exists at this address (standard wallet / EOA or undeployed address).',
    };
  }

  const name = (intro.name || '').trim() || `BEP-20 ${cleanAddr.slice(0, 8)}`;
  const symbol = (intro.symbol || '').trim().toUpperCase() || `TKN${cleanAddr.slice(2, 6).toUpperCase()}`;
  const decimals = Number.isFinite(Number(intro.decimals)) ? Number(intro.decimals) : 18;
  const totalSupplyFormatted = intro.totalSupplyFormatted || '0';

  if (!intro.symbol && !intro.name) {
    return {
      valid: false,
      isContract: true,
      contractAddress: normAddr,
      name,
      symbol,
      decimals,
      totalSupplyFormatted,
      logoUrl: null,
      hasLiquidity: false,
      pairAddress: null,
      quoteTokenSymbol: 'WBNB',
      liquidityBnb: 0,
      liquidityUsd: 0,
      derivedPriceBnb: 0,
      derivedPriceUsd: 0,
      routingPath: [],
      riskFlags: ['non_bep20_contract'],
      metadataSource: 'bsc_rpc',
      error: 'Contract exists on BSC, but does not expose standard BEP-20 name/symbol metadata.',
    };
  }

  // Probe PancakeSwap V2 liquidity pools across WBNB, USDT, USDC, FDUSD in parallel
  const quoteCandidates: Array<{ sym: 'WBNB' | 'USDT' | 'USDC' | 'FDUSD'; addr: string; dec: number }> = [
    { sym: 'WBNB', addr: WBNB_ADDRESS, dec: 18 },
    { sym: 'USDT', addr: USDT_BSC_ADDRESS, dec: 18 },
    { sym: 'USDC', addr: USDC_BSC_ADDRESS, dec: 18 },
    { sym: 'FDUSD', addr: FDUSD_BSC_ADDRESS, dec: 18 },
  ];

  const poolResults = await Promise.all(
    quoteCandidates
      .filter((qc) => normalizeAddress(qc.addr) !== normAddr)
      .map(async (qc) => {
        try {
          const getPairData = encodeFunctionData({
            abi: PANCAKE_FACTORY_ABI,
            functionName: 'getPair',
            args: [qc.addr as `0x${string}`, cleanAddr as `0x${string}`],
          });
          const rawPair = await rpcCall(rpcUrl, 'eth_call', [{ to: PANCAKESWAP_V2_FACTORY, data: getPairData }, 'latest']);
          const pairAddress = String(
            decodeFunctionResult({
              abi: PANCAKE_FACTORY_ABI,
              functionName: 'getPair',
              data: rawPair,
            })
          ).toLowerCase();
          if (!isValidEvmAddress(pairAddress)) return null;

          const token0Data = encodeFunctionData({ abi: PANCAKE_PAIR_ABI, functionName: 'token0' });
          const reservesData = encodeFunctionData({ abi: PANCAKE_PAIR_ABI, functionName: 'getReserves' });
          const [rawToken0, rawReserves] = await Promise.all([
            rpcCall(rpcUrl, 'eth_call', [{ to: pairAddress, data: token0Data }, 'latest']),
            rpcCall(rpcUrl, 'eth_call', [{ to: pairAddress, data: reservesData }, 'latest']),
          ]);
          const token0 = String(decodeFunctionResult({ abi: PANCAKE_PAIR_ABI, functionName: 'token0', data: rawToken0 })).toLowerCase();
          const reserves = decodeFunctionResult({
            abi: PANCAKE_PAIR_ABI,
            functionName: 'getReserves',
            data: rawReserves,
          }) as [bigint, bigint, number];

          const isQuoteToken0 = token0 === normalizeAddress(qc.addr);
          const quoteReserveRaw = isQuoteToken0 ? reserves[0] : reserves[1];
          const tokenReserveRaw = isQuoteToken0 ? reserves[1] : reserves[0];
          const quoteReserve = Number(formatUnits(quoteReserveRaw, qc.dec));
          const tokenReserve = Number(formatUnits(tokenReserveRaw, decimals));
          if (quoteReserve <= 0 || tokenReserve <= 0) return null;

          const liqUsd =
            qc.sym === 'WBNB'
              ? bnbUsd > 0
                ? Math.round(quoteReserve * 2 * bnbUsd * 100) / 100
                : 0
              : Math.round(quoteReserve * 2 * 100) / 100;
          const liqBnb =
            qc.sym === 'WBNB'
              ? roundBnb(quoteReserve)
              : bnbUsd > 0
              ? roundBnb((quoteReserve * 2) / bnbUsd)
              : 0;

          return {
            pairAddress,
            quoteTokenSymbol: qc.sym,
            liquidityBnb: liqBnb,
            liquidityUsd: liqUsd,
            hasPool: true,
          };
        } catch {
          return null;
        }
      })
  );

  let bestPool: {
    pairAddress: string | null;
    quoteTokenSymbol: 'WBNB' | 'USDT' | 'USDC' | 'FDUSD';
    liquidityBnb: number;
    liquidityUsd: number;
    hasPool: boolean;
  } = {
    pairAddress: null,
    quoteTokenSymbol: 'WBNB',
    liquidityBnb: 0,
    liquidityUsd: 0,
    hasPool: false,
  };

  for (const res of poolResults) {
    if (!res) continue;
    if (!bestPool.hasPool || res.liquidityUsd > bestPool.liquidityUsd || res.liquidityBnb > bestPool.liquidityBnb) {
      bestPool = res;
    }
  }

  let derivedPriceBnb = normAddr === normalizeAddress(WBNB_ADDRESS) ? 1 : 0;
  let derivedPriceUsd = normAddr === normalizeAddress(WBNB_ADDRESS) ? bnbUsd : 0;
  let routingPath: string[] = [];

  if (normAddr !== normalizeAddress(WBNB_ADDRESS)) {
    const unitQuote = await quotePancakeSwapTokenToToken(
      rpcUrl,
      cleanAddr,
      WBNB_ADDRESS,
      1,
      decimals,
      18,
      2
    );
    if (unitQuote.ok && unitQuote.estimatedOut > 0) {
      derivedPriceBnb = roundBnb(unitQuote.estimatedOut);
      derivedPriceUsd = bnbUsd > 0 ? Math.round(derivedPriceBnb * bnbUsd * 1e6) / 1e6 : 0;
      routingPath = [...unitQuote.path].reverse();
    } else {
      const tinyQuote = await quotePancakeSwapTokenToToken(
        rpcUrl,
        WBNB_ADDRESS,
        cleanAddr,
        0.01,
        18,
        decimals,
        2
      );
      if (tinyQuote.ok && tinyQuote.estimatedOut > 0) {
        derivedPriceBnb = roundBnb(0.01 / tinyQuote.estimatedOut);
        derivedPriceUsd = bnbUsd > 0 ? Math.round(derivedPriceBnb * bnbUsd * 1e6) / 1e6 : 0;
        routingPath = tinyQuote.path;
      }
    }
  }

  let logoUrl: string | null = null;
  let metadataSource = 'bsc_rpc+pancakeswap_v2';

  // Keyless public DexScreener enrichment (logo + fallback USD price)
  {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    try {
      const dsRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${normAddr}`, {
        signal: controller.signal,
      });
      if (dsRes.ok) {
        const dsJson: any = await dsRes.json().catch(() => null);
        const bscPair = (Array.isArray(dsJson?.pairs) ? dsJson.pairs : []).find(
          (p: any) => String(p?.chainId || '').toLowerCase() === 'bsc'
        );
        if (bscPair?.info?.imageUrl) {
          logoUrl = String(bscPair.info.imageUrl);
        }
        if (Number(bscPair?.priceUsd || 0) > 0 && derivedPriceUsd <= 0) {
          derivedPriceUsd = Number(bscPair.priceUsd);
          if (bnbUsd > 0) derivedPriceBnb = roundBnb(derivedPriceUsd / bnbUsd);
        }
        if (bscPair) metadataSource = 'bsc_rpc+dexscreener';
      }
    } catch {} finally {
      clearTimeout(timer);
    }
  }

  // Keyless public CoinGecko fallback if logo or price still missing
  if (!logoUrl || derivedPriceUsd <= 0) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2600);
    try {
      const cgRes = await fetch(
        `https://api.coingecko.com/api/v3/coins/binance-smart-chain/contract/${normAddr}`,
        { signal: controller.signal }
      );
      if (cgRes.ok) {
        const cgData: any = await cgRes.json().catch(() => null);
        if (!logoUrl && (cgData?.image?.small || cgData?.image?.thumb)) {
          logoUrl = String(cgData.image.small || cgData.image.thumb);
        }
        if (Number(cgData?.market_data?.current_price?.usd || 0) > 0 && derivedPriceUsd <= 0) {
          derivedPriceUsd = Number(cgData.market_data.current_price.usd);
          if (bnbUsd > 0) derivedPriceBnb = roundBnb(derivedPriceUsd / bnbUsd);
        }
        metadataSource = metadataSource.includes('dexscreener')
          ? 'bsc_rpc+dexscreener+coingecko'
          : 'bsc_rpc+coingecko';
      }
    } catch {} finally {
      clearTimeout(timer);
    }
  }

  const riskFlags: string[] = [];
  if (!bestPool.hasPool) riskFlags.push('no_dex_liquidity');
  else if (bestPool.liquidityUsd > 0 && bestPool.liquidityUsd < 5000) riskFlags.push('low_liquidity');

  const finalResult: DiscoveredBep20Metadata = {
    valid: true,
    isContract: true,
    contractAddress: normAddr,
    name,
    symbol,
    decimals,
    totalSupplyFormatted,
    logoUrl,
    hasLiquidity: bestPool.hasPool,
    pairAddress: bestPool.pairAddress,
    quoteTokenSymbol: bestPool.quoteTokenSymbol,
    liquidityBnb: bestPool.liquidityBnb,
    liquidityUsd: bestPool.liquidityUsd,
    derivedPriceBnb,
    derivedPriceUsd,
    routingPath,
    riskFlags,
    metadataSource,
  };
  discoveredContractCache.set(normAddr, { fetchedAt: Date.now(), data: finalResult });
  return finalResult;
}

