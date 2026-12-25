import {
  decodeFunctionResult,
  encodeDeployData,
  encodeFunctionData,
  formatEther,
  formatUnits,
  parseEther,
  parseUnits,
} from 'viem';
import {
  getReownProjectId,
  initReownWalletProvider,
  disconnectReownWalletProvider,
} from '../lib/reown';
import { getNetworkByChainId, type MultichainNetwork } from '../lib/chains';
import { toSafeDecimalString } from './format';
import type {
  DetectedWalletInfo,
  WalletProviderMode,
  Web3EnvironmentInfo,
} from '../types';

export const BSC_CHAIN_ID = 56;
export const BSC_CHAIN_HEX = '0x38';
export const BSC_EXPLORER_URL = 'https://bscscan.com';
export const PANCAKESWAP_V2_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
export const WBNB_ADDRESS = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
export const NATIVE_BNB_CONTRACT = 'native';

export type { WalletProviderMode };

export interface Eip1193Provider {
  request: (args: { method: string; params?: any[] | Record<string, any> }) => Promise<any>;
  on?: (event: string, listener: (...args: any[]) => void) => void;
  removeListener?: (event: string, listener: (...args: any[]) => void) => void;
  disconnect?: () => Promise<void>;
  isMetaMask?: boolean;
  isTrust?: boolean;
  isTrustWallet?: boolean;
  isBinance?: boolean;
  isOkxWallet?: boolean;
  isOKExWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isRainbow?: boolean;
}

export function getPublicIntercoolerConfig(): {
  chainId: number;
  receivingWallet: string;
  walletConnectProjectId: string;
} {
  if (typeof window === 'undefined') {
    return { chainId: BSC_CHAIN_ID, receivingWallet: '', walletConnectProjectId: '' };
  }
  const w = (window as any).__TRADE_CONFIG__ || (window as any).__INTERCOOLER_CONFIG__ || {};
  return {
    chainId: Number(w.chainId || BSC_CHAIN_ID),
    receivingWallet: String(w.receivingWallet || '').trim(),
    walletConnectProjectId: getReownProjectId(w.walletConnectProjectId),
  };
}

export const WEB3_PROVIDERS_CHANGED_EVENT = 'simple2x:providers-changed';

let activeProvider: Eip1193Provider | null = null;
const discoveredProviders: Array<{ info: { name: string; rdns?: string; uuid?: string; icon?: string }; provider: Eip1193Provider }> = [];
let eip6963Initialized = false;
let lastEip6963RequestAt = 0;

function timeoutPromise<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function requestWithTimeout<T = any>(
  provider: Eip1193Provider,
  args: { method: string; params?: any[] | Record<string, any> },
  timeoutMs: number = 15000,
  timeoutMessage?: string
): Promise<T> {
  return timeoutPromise(
    provider.request(args),
    timeoutMs,
    timeoutMessage || `Wallet request (${args.method}) timed out. Check your wallet app and try again.`
  );
}

export function requestEip6963ProvidersOnce(force: boolean = false): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (!force && now - lastEip6963RequestAt < 2500) return;
  lastEip6963RequestAt = now;
  try {
    window.dispatchEvent(new Event('eip6963:requestProvider'));
  } catch {}
}

if (typeof window !== 'undefined' && !eip6963Initialized) {
  eip6963Initialized = true;
  window.addEventListener('eip6963:announceProvider', (event: any) => {
    const detail = event?.detail;
    if (!detail?.provider) return;
    const exists = discoveredProviders.some(
      (p) =>
        p.provider === detail.provider ||
        (detail.info?.uuid && p.info?.uuid && p.info.uuid === detail.info.uuid)
    );
    if (!exists) {
      discoveredProviders.push(detail);
      try {
        window.dispatchEvent(new Event(WEB3_PROVIDERS_CHANGED_EVENT));
      } catch {}
    }
  });
  requestEip6963ProvidersOnce(true);
}

function getAllEthereumProviders(): Eip1193Provider[] {
  if (typeof window === 'undefined') return [];
  const eth = (window as any).ethereum;
  const list: Eip1193Provider[] = [];
  if (Array.isArray(eth?.providers)) {
    for (const p of eth.providers) {
      if (p?.request && !list.includes(p)) list.push(p);
    }
  } else if (eth?.request) {
    list.push(eth);
  }
  return list;
}

export function getMetaMaskProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eip6963MetaMask = discoveredProviders.find(
    (p) =>
      p.info?.rdns?.toLowerCase().includes('metamask') ||
      p.info?.name?.toLowerCase().includes('metamask')
  );
  if (eip6963MetaMask?.provider) return eip6963MetaMask.provider;

  const list = getAllEthereumProviders();
  const pureMm = list.find(
    (p) => p.isMetaMask && !p.isTrust && !p.isTrustWallet && !p.isBinance && !p.isOkxWallet && !p.isOKExWallet
  );
  if (pureMm) return pureMm;
  return list.find((p) => p.isMetaMask) || null;
}

export function getTrustWalletProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eip6963Trust = discoveredProviders.find(
    (p) =>
      p.info?.rdns?.toLowerCase().includes('trust') ||
      p.info?.name?.toLowerCase().includes('trust wallet')
  );
  if (eip6963Trust?.provider) return eip6963Trust.provider;

  const tw = (window as any).trustwallet;
  if (tw?.ethereum?.request) return tw.ethereum;
  if (tw?.request) return tw;

  return getAllEthereumProviders().find((p) => p.isTrust || p.isTrustWallet) || null;
}

export function getBinanceWeb3Provider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eip6963Binance = discoveredProviders.find(
    (p) =>
      p.info?.rdns?.toLowerCase().includes('binance') ||
      p.info?.name?.toLowerCase().includes('binance')
  );
  if (eip6963Binance?.provider) return eip6963Binance.provider;

  const bc = (window as any).BinanceChain;
  if (bc?.request) return bc;

  return getAllEthereumProviders().find((p) => p.isBinance) || null;
}

export function getOkxWalletProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eip6963Okx = discoveredProviders.find(
    (p) =>
      p.info?.rdns?.toLowerCase().includes('okx') ||
      p.info?.rdns?.toLowerCase().includes('okex') ||
      p.info?.name?.toLowerCase().includes('okx')
  );
  if (eip6963Okx?.provider) return eip6963Okx.provider;

  const okx = (window as any).okxwallet;
  if (okx?.request) return okx;

  return getAllEthereumProviders().find((p) => p.isOkxWallet || p.isOKExWallet) || null;
}

export function getCoinbaseWalletProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eip = discoveredProviders.find(
    (p) =>
      p.info?.rdns?.toLowerCase().includes('coinbase') ||
      p.info?.name?.toLowerCase().includes('coinbase')
  );
  if (eip?.provider) return eip.provider;
  const cb = (window as any).coinbaseWalletExtension;
  if (cb?.request) return cb;
  return getAllEthereumProviders().find((p) => p.isCoinbaseWallet) || null;
}

export function getRainbowWalletProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  const eip = discoveredProviders.find(
    (p) =>
      p.info?.rdns?.toLowerCase().includes('rainbow') ||
      p.info?.name?.toLowerCase().includes('rainbow')
  );
  if (eip?.provider) return eip.provider;
  return getAllEthereumProviders().find((p) => p.isRainbow) || null;
}

export function getAllDiscoveredEip6963Wallets(): Array<{
  uuid: string;
  name: string;
  rdns?: string;
  icon?: string;
  provider: Eip1193Provider;
}> {
  return discoveredProviders.map((d, i) => ({
    uuid: d.info?.uuid || `${d.info?.rdns || d.info?.name || 'wallet'}-${i}`,
    name: d.info?.name || 'Web3 Wallet',
    rdns: d.info?.rdns,
    icon: d.info?.icon,
    provider: d.provider,
  }));
}

export function getSolanaProvider(): any | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  if (w.phantom?.solana?.isPhantom) return w.phantom.solana;
  if (w.solflare?.isSolflare) return w.solflare;
  if (w.solana && (w.solana.isPhantom || w.solana.isSolflare || typeof w.solana.connect === 'function')) {
    return w.solana;
  }
  return null;
}

export async function connectSolanaWallet(): Promise<{ address: string; providerName: string }> {
  const sol = getSolanaProvider();
  if (!sol) {
    throw new Error('No Solana wallet detected. Install Phantom or Solflare extension or use their in-app browser.');
  }
  const resp = await timeoutPromise(
    Promise.resolve(sol.connect()),
    60000,
    'Solana wallet connection timed out.'
  );
  const pubkey = resp?.publicKey?.toString?.() || sol.publicKey?.toString?.() || '';
  if (!pubkey) throw new Error('Solana wallet did not return a public key.');
  const providerName = sol.isPhantom ? 'Phantom' : sol.isSolflare ? 'Solflare' : 'Solana Wallet';
  return { address: pubkey, providerName };
}

export async function disconnectSolanaWallet(): Promise<void> {
  const sol = getSolanaProvider();
  if (sol?.disconnect) {
    try {
      await timeoutPromise(Promise.resolve(sol.disconnect()), 3000, 'Solana disconnect timeout');
    } catch {}
  }
}

export function getInjectedAutoProvider(): Eip1193Provider | null {
  if (typeof window === 'undefined') return null;
  return (
    getTrustWalletProvider() ||
    getBinanceWeb3Provider() ||
    getOkxWalletProvider() ||
    getCoinbaseWalletProvider() ||
    getRainbowWalletProvider() ||
    getMetaMaskProvider() ||
    discoveredProviders[0]?.provider ||
    getAllEthereumProviders()[0] ||
    null
  );
}

export function formatWalletProviderName(mode?: WalletProviderMode | null): string {
  switch (mode) {
    case 'trustwallet':
      return 'Trust Wallet';
    case 'coinbase':
      return 'Coinbase Wallet';
    case 'rainbow':
      return 'Rainbow Wallet';
    case 'binance':
      return 'Binance Web3 Wallet';
    case 'okx':
      return 'OKX Wallet';
    case 'walletconnect':
      return 'WalletConnect';
    case 'eip6963':
      return 'Browser Extension Wallet';
    case 'solana':
      return 'Solana Wallet';
    case 'injected':
      return 'DApp Browser Wallet';
    case 'metamask':
    default:
      return 'MetaMask';
  }
}

export function detectWeb3Environment(): Web3EnvironmentInfo {
  if (typeof window === 'undefined') {
    return {
      isMobile: false,
      isDAppBrowser: false,
      activeDAppName: null,
      hasAnyInjected: false,
      hasSolanaInjected: false,
      providers: [],
      eip6963Wallets: [],
      deepLinks: {
        metamask: 'https://metamask.app.link/',
        trustwallet: 'https://link.trustwallet.com/',
        coinbase: 'https://go.cb-w.com/',
        rainbow: 'https://rnbwapp.com/',
        okx: 'https://www.okx.com/web3',
      },
    };
  }

  const ua = navigator.userAgent || '';
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const mm = Boolean(getMetaMaskProvider());
  const tw = Boolean(getTrustWalletProvider());
  const cb = Boolean(getCoinbaseWalletProvider());
  const rb = Boolean(getRainbowWalletProvider());
  const binance = Boolean(getBinanceWeb3Provider());
  const okx = Boolean(getOkxWalletProvider());
  const sol = Boolean(getSolanaProvider());
  const anyInjected = Boolean(getInjectedAutoProvider());

  let activeDAppName: string | null = null;
  if (/Trust/i.test(ua) || (isMobile && tw)) activeDAppName = 'Trust Wallet';
  else if (/CoinbaseBrowser/i.test(ua) || (isMobile && cb)) activeDAppName = 'Coinbase Wallet';
  else if (/MetaMaskMobile/i.test(ua) || (isMobile && mm && !tw && !binance && !okx && !cb)) activeDAppName = 'MetaMask';
  else if (/BNC|Binance/i.test(ua) || (isMobile && binance)) activeDAppName = 'Binance Web3 Wallet';
  else if (/OKApp|OKEx/i.test(ua) || (isMobile && okx)) activeDAppName = 'OKX Wallet';
  else if (/Rainbow/i.test(ua) || (isMobile && rb)) activeDAppName = 'Rainbow Wallet';
  else if (isMobile && anyInjected) activeDAppName = 'Mobile DApp Wallet';

  const isDAppBrowser = Boolean(activeDAppName);

  const currentUrl = window.location.href;
  const hostAndPath = window.location.host + window.location.pathname + window.location.search;
  const deepLinks = {
    metamask: `https://metamask.app.link/dapp/${hostAndPath}`,
    trustwallet: `https://link.trustwallet.com/open_url?coin_id=20000714&url=${encodeURIComponent(currentUrl)}`,
    coinbase: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(currentUrl)}`,
    rainbow: `https://rnbwapp.com/wc`,
    okx: `https://www.okx.com/download?appendQuery=true&deeplink=${encodeURIComponent(
      `okx://wallet/dapp/url?dappUrl=${encodeURIComponent(currentUrl)}`
    )}`,
  };

  const providers: DetectedWalletInfo[] = [
    { id: 'metamask', name: 'MetaMask', detected: mm, isDAppBrowser: activeDAppName === 'MetaMask' },
    { id: 'trustwallet', name: 'Trust Wallet', detected: tw, isDAppBrowser: activeDAppName === 'Trust Wallet' },
    { id: 'coinbase', name: 'Coinbase Wallet', detected: cb, isDAppBrowser: activeDAppName === 'Coinbase Wallet' },
    { id: 'rainbow', name: 'Rainbow Wallet', detected: rb, isDAppBrowser: activeDAppName === 'Rainbow Wallet' },
    { id: 'binance', name: 'Binance Web3 Wallet', detected: binance, isDAppBrowser: activeDAppName === 'Binance Web3 Wallet' },
    { id: 'okx', name: 'OKX Wallet', detected: okx, isDAppBrowser: activeDAppName === 'OKX Wallet' },
    { id: 'solana', name: 'Solana (Phantom / Solflare)', detected: sol },
    { id: 'walletconnect', name: 'WalletConnect (QR / Mobile)', detected: true },
  ];

  if (anyInjected) {
    providers.unshift({
      id: 'injected',
      name: activeDAppName ? `Auto-Detected (${activeDAppName})` : 'Browser DApp Wallet',
      detected: true,
      isDAppBrowser,
    });
  }

  return {
    isMobile,
    isDAppBrowser,
    activeDAppName,
    hasAnyInjected: anyInjected,
    hasSolanaInjected: sol,
    providers,
    eip6963Wallets: discoveredProviders.map((d, i) => ({
      uuid: d.info?.uuid || `${d.info?.rdns || d.info?.name || 'wallet'}-${i}`,
      name: d.info?.name || 'Web3 Wallet',
      rdns: d.info?.rdns,
      icon: d.info?.icon,
    })),
    deepLinks,
  };
}

export async function switchToBscMainnet(provider: Eip1193Provider): Promise<void> {
  try {
    const currentHex = await requestWithTimeout(provider, { method: 'eth_chainId' }, 8000).catch(() => null);
    if (currentHex && Number(BigInt(currentHex)) === BSC_CHAIN_ID) {
      return;
    }
  } catch {}

  try {
    await requestWithTimeout(
      provider,
      {
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: BSC_CHAIN_HEX }],
      },
      60000,
      'Network switch confirmation timed out in your wallet.'
    );
  } catch (err: any) {
    if (err?.code === 4001) {
      throw new Error('Network switch to BNB Smart Chain Mainnet was rejected in your wallet.');
    }
    if (err?.code === 4902 || String(err?.message || '').includes('4902')) {
      await requestWithTimeout(
        provider,
        {
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: BSC_CHAIN_HEX,
              chainName: 'BNB Smart Chain Mainnet',
              nativeCurrency: {
                name: 'BNB',
                symbol: 'BNB',
                decimals: 18,
              },
              rpcUrls: ['https://bsc-dataseed.binance.org/'],
              blockExplorerUrls: [BSC_EXPLORER_URL],
            },
          ],
        },
        60000,
        'Adding BNB Smart Chain network timed out in your wallet.'
      );
    } else {
      throw err;
    }
  }
}

export async function ensureBscMainnetNetwork(provider?: Eip1193Provider | null): Promise<number> {
  const prov = provider || getActiveWeb3Provider();
  if (!prov) throw new Error('No Web3 wallet provider is connected.');
  await switchToBscMainnet(prov);
  const chainHex = await requestWithTimeout(prov, { method: 'eth_chainId' }, 8000);
  return Number(BigInt(chainHex || '0x0'));
}

export async function switchToNetwork(
  targetChainId: number,
  provider?: Eip1193Provider | null
): Promise<number> {
  const prov = provider || getActiveWeb3Provider();
  if (!prov) throw new Error('No Web3 wallet provider is connected.');
  const net: MultichainNetwork | null = getNetworkByChainId(targetChainId);
  if (!net || net.family !== 'evm') {
    throw new Error('Selected network does not support EVM chain switching.');
  }

  try {
    const currentHex = await requestWithTimeout(prov, { method: 'eth_chainId' }, 8000).catch(() => null);
    if (currentHex && Number(BigInt(currentHex)) === net.chainId) {
      return net.chainId;
    }
  } catch {}

  try {
    await requestWithTimeout(
      prov,
      {
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: net.chainIdHex }],
      },
      60000,
      `Network switch to ${net.name} timed out in your wallet.`
    );
  } catch (err: any) {
    if (err?.code === 4001) {
      throw new Error(`Switching to ${net.name} was rejected in your wallet.`);
    }
    if (err?.code === 4902 || String(err?.message || '').includes('4902')) {
      await requestWithTimeout(
        prov,
        {
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: net.chainIdHex,
              chainName: net.name,
              nativeCurrency: net.nativeCurrency,
              rpcUrls: net.defaultRpcUrls.slice(0, 2),
              blockExplorerUrls: [net.explorerUrl],
            },
          ],
        },
        60000,
        `Adding ${net.name} timed out in your wallet.`
      );
    } else {
      throw err;
    }
  }

  const nextHex = await requestWithTimeout(prov, { method: 'eth_chainId' }, 8000).catch(() => net.chainIdHex);
  return Number(BigInt(nextHex || '0x0'));
}

export async function connectEvmWallet(
  mode: WalletProviderMode,
  explicitWcProjectId?: string,
  options?: { targetChainId?: number; eip6963Uuid?: string; silent?: boolean }
): Promise<{
  provider: Eip1193Provider;
  address: string;
  chainId: number;
  providerType: WalletProviderMode;
}> {
  if (typeof window === 'undefined') {
    throw new Error('Wallet connection is only available in the browser.');
  }

  let provider: Eip1193Provider | null = null;
  let resolvedMode: WalletProviderMode = mode;

  if (mode === 'eip6963' && options?.eip6963Uuid) {
    const found = discoveredProviders.find((d, i) => {
      const uid = d.info?.uuid || `${d.info?.rdns || d.info?.name || 'wallet'}-${i}`;
      return uid === options.eip6963Uuid;
    });
    provider = found?.provider || null;
    if (!provider) {
      throw new Error('Selected wallet extension is no longer available.');
    }
  } else if (mode === 'metamask') {
    provider = getMetaMaskProvider();
    if (!provider) {
      throw new Error(
        'MetaMask extension or DApp browser was not detected. Open inside MetaMask mobile app or choose WalletConnect.'
      );
    }
  } else if (mode === 'trustwallet') {
    provider = getTrustWalletProvider();
    if (!provider) {
      throw new Error(
        'Trust Wallet was not detected in this browser. Open via Trust Wallet DApp link or connect with WalletConnect.'
      );
    }
  } else if (mode === 'coinbase') {
    provider = getCoinbaseWalletProvider();
    if (!provider) {
      throw new Error(
        'Coinbase Wallet extension was not detected. Open in Coinbase Wallet browser or choose WalletConnect.'
      );
    }
  } else if (mode === 'rainbow') {
    provider = getRainbowWalletProvider();
    if (!provider) {
      throw new Error(
        'Rainbow Wallet extension was not detected. Connect via WalletConnect QR or mobile wallet.'
      );
    }
  } else if (mode === 'binance') {
    provider = getBinanceWeb3Provider();
    if (!provider) {
      throw new Error(
        'Binance Web3 Wallet extension was not detected. Choose WalletConnect and select Binance Wallet from the modal.'
      );
    }
  } else if (mode === 'okx') {
    provider = getOkxWalletProvider();
    if (!provider) {
      throw new Error(
        'OKX Wallet extension or DApp browser was not detected. Open via OKX Wallet or connect via WalletConnect.'
      );
    }
  } else if (mode === 'injected') {
    provider = getInjectedAutoProvider();
    if (!provider) {
      throw new Error('No browser or DApp wallet detected. Use WalletConnect to scan QR or open a mobile wallet.');
    }
    if (provider.isTrust || provider.isTrustWallet) resolvedMode = 'trustwallet';
    else if (provider.isBinance) resolvedMode = 'binance';
    else if (provider.isOkxWallet || provider.isOKExWallet) resolvedMode = 'okx';
    else if (provider.isCoinbaseWallet) resolvedMode = 'coinbase';
    else if (provider.isRainbow) resolvedMode = 'rainbow';
    else if (provider.isMetaMask) resolvedMode = 'metamask';
  }

  let requestedAccounts: string[] = [];
  try {
    if (resolvedMode === 'walletconnect') {
      const wcProvider = await initReownWalletProvider(explicitWcProjectId);
      provider = wcProvider as unknown as Eip1193Provider;
      if (options?.targetChainId) {
        await switchToNetwork(options.targetChainId, provider).catch(() => {});
      }
    } else if (provider) {
      if (options?.silent) {
        requestedAccounts =
          (await requestWithTimeout(provider, { method: 'eth_accounts' }, 5000).catch(() => [])) || [];
      } else {
        const reqRes = await requestWithTimeout(
          provider,
          { method: 'eth_requestAccounts' },
          90000,
          'Wallet connection prompt timed out. Open your wallet app and approve the connection.'
        ).catch((err: any) => {
          if (err?.code === 4001 || String(err?.message || '').toLowerCase().includes('timed out')) {
            throw err;
          }
          return null;
        });
        if (Array.isArray(reqRes) && reqRes.length > 0) {
          requestedAccounts = reqRes;
        }
        if (options?.targetChainId) {
          await switchToNetwork(options.targetChainId, provider).catch((err: any) => {
            if (err?.code === 4001) throw err;
          });
        }
      }
    }
  } catch (err: any) {
    if (err?.code === 4001) {
      throw new Error('Wallet connection request was rejected.');
    }
    throw err;
  }

  if (!provider) {
    throw new Error('Unable to initialize Web3 wallet provider.');
  }

  let accounts: string[] = requestedAccounts;
  if (!accounts || accounts.length === 0) {
    accounts =
      (await requestWithTimeout(provider, { method: 'eth_accounts' }, 8000).catch(() => [])) || [];
  }
  const address = accounts?.[0];
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) {
    throw new Error('No wallet account was returned by your wallet provider.');
  }

  const chainHex = await requestWithTimeout(provider, { method: 'eth_chainId' }, 8000).catch(() => '0x38');
  const chainId = Number(BigInt(chainHex || '0x0'));

  activeProvider = provider;
  return {
    provider,
    address: address.toLowerCase(),
    chainId,
    providerType: resolvedMode,
  };
}

export async function signWalletOwnershipMessage(
  walletAddress: string,
  chainId: number,
  provider?: Eip1193Provider | null
): Promise<{ message: string; signature: string }> {
  const prov = provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect an EVM wallet first.');
  const nonce = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const message =
    `SIMPLE 2X Wallet Verification\n\n` +
    `Address: ${walletAddress}\n` +
    `Chain ID: ${chainId}\n` +
    `Nonce: ${nonce}\n` +
    `Issued At: ${new Date().toISOString()}\n\n` +
    `Signing this message proves wallet ownership and costs no gas.`;
  const signature = await requestWithTimeout(
    prov,
    {
      method: 'personal_sign',
      params: [message, walletAddress],
    },
    90000,
    'Message signature timed out in your wallet.'
  );
  return { message, signature: String(signature) };
}

export async function executePreparedEvmTx(params: {
  from: string;
  chainId: number;
  transaction: { to: string; data: string; value?: string; gas?: string };
  provider?: Eip1193Provider | null;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect an EVM wallet first.');
  await switchToNetwork(params.chainId, prov);

  const txParams: Record<string, any> = {
    from: params.from,
    to: params.transaction.to,
    data: params.transaction.data,
  };
  if (params.transaction.value && params.transaction.value !== '0' && params.transaction.value !== '0x0') {
    const rawVal = String(params.transaction.value);
    txParams.value = rawVal.startsWith('0x') ? rawVal : '0x' + BigInt(rawVal).toString(16);
  }
  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [txParams],
    },
    120000,
    'Swap transaction confirmation timed out in your wallet.'
  );
  return String(txHash);
}

export async function executeExactErc20ApprovalForChain(params: {
  from: string;
  chainId: number;
  tokenAddress: string;
  spenderAddress: string;
  amountTokens: number;
  decimals: number;
  provider?: Eip1193Provider | null;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect an EVM wallet first.');
  await switchToNetwork(params.chainId, prov);

  const currentAllowance = await getErc20Allowance(
    params.tokenAddress,
    params.from,
    params.spenderAddress,
    params.decimals,
    prov
  );
  if (currentAllowance >= params.amountTokens) {
    return '';
  }

  const safeDec = Math.min(18, Math.max(0, Number(params.decimals ?? 18)));
  const approveAmount = parseUnits(safeFormatDecimal(params.amountTokens, safeDec), safeDec);
  const data = encodeFunctionData({
    abi: ERC20_TRADE_ABI,
    functionName: 'approve',
    args: [params.spenderAddress as `0x${string}`, approveAmount],
  });
  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          to: params.tokenAddress,
          data,
        },
      ],
    },
    120000,
    'Token approval transaction timed out in your wallet.'
  );
  return String(txHash);
}

export async function executeSolanaSwapTx(swapTransactionBase64: string): Promise<string> {
  const sol = getSolanaProvider();
  if (!sol) throw new Error('Connect a Solana wallet (Phantom or Solflare) first.');
  if (!swapTransactionBase64) throw new Error('No Solana transaction payload returned by Jupiter.');

  // Decode base64 bytes for VersionedTransaction signing when wallet supports signAndSendTransaction
  const binStr = atob(swapTransactionBase64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);

  // Dynamically load @solana/web3.js if installed; otherwise pass raw error explaining wallet requirement
  try {
    const modName = '@solana/web3.js';
    const web3: any = await import(/* @vite-ignore */ modName);
    const tx = web3.VersionedTransaction.deserialize(bytes);
    const res = await timeoutPromise(
      Promise.resolve(sol.signAndSendTransaction(tx)),
      120000,
      'Solana swap signature timed out.'
    );
    return String(res?.signature || res);
  } catch (err: any) {
    throw new Error(
      err?.message?.includes('Solana swap') || err?.code === 4001
        ? err.message
        : 'Install @solana/web3.js or execute this Jupiter swap directly inside Phantom/Solflare wallet.'
    );
  }
}

export function getActiveWeb3Provider(): Eip1193Provider | null {
  return activeProvider || getInjectedAutoProvider();
}

export async function disconnectActiveWeb3Wallet(): Promise<void> {
  try {
    if (activeProvider && typeof activeProvider.disconnect === 'function') {
      await timeoutPromise(activeProvider.disconnect(), 4000, 'Disconnect timeout');
    }
  } catch {}
  await disconnectReownWalletProvider();
  activeProvider = null;
}

export async function getConnectedChainId(provider?: Eip1193Provider | null): Promise<number> {
  const prov = provider || getActiveWeb3Provider();
  if (!prov) return 0;
  try {
    const hex = await requestWithTimeout(prov, { method: 'eth_chainId' }, 8000);
    return Number(BigInt(hex || '0x0'));
  } catch {
    return 0;
  }
}

export async function readOnChainBnbBalance(address: string, provider?: Eip1193Provider | null): Promise<number> {
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address)) return 0;
  const prov = provider || getActiveWeb3Provider();
  if (prov) {
    try {
      const hex = await requestWithTimeout(
        prov,
        { method: 'eth_getBalance', params: [address, 'latest'] },
        8000
      );
      const val = Number(formatEther(BigInt(hex || '0x0')));
      return Number.isFinite(val) ? Math.round(val * 1e6) / 1e6 : 0;
    } catch {}
  }
  return 0;
}

const ERC20_TRADE_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'value', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

export async function getErc20Balance(
  tokenAddress: string,
  ownerAddress: string,
  decimals: number = 18,
  provider?: Eip1193Provider | null
): Promise<number> {
  const prov = provider || getActiveWeb3Provider();
  if (!prov || !/^0x[a-fA-F0-9]{40}$/.test(tokenAddress) || !/^0x[a-fA-F0-9]{40}$/.test(ownerAddress)) {
    return 0;
  }
  try {
    const data = encodeFunctionData({
      abi: ERC20_TRADE_ABI,
      functionName: 'balanceOf',
      args: [ownerAddress as `0x${string}`],
    });
    const raw = await requestWithTimeout(
      prov,
      {
        method: 'eth_call',
        params: [{ to: tokenAddress, data }, 'latest'],
      },
      8000
    );
    const val = decodeFunctionResult({
      abi: ERC20_TRADE_ABI,
      functionName: 'balanceOf',
      data: raw,
    }) as bigint;
    const formatted = Number(formatUnits(val, decimals));
    return Number.isFinite(formatted) ? Math.round(formatted * 1e6) / 1e6 : 0;
  } catch {
    return 0;
  }
}

export async function getErc20Allowance(
  tokenAddress: string,
  ownerAddress: string,
  spenderAddress: string = PANCAKESWAP_V2_ROUTER,
  decimals: number = 18,
  provider?: Eip1193Provider | null
): Promise<number> {
  const prov = provider || getActiveWeb3Provider();
  if (!prov || !/^0x[a-fA-F0-9]{40}$/.test(tokenAddress) || !/^0x[a-fA-F0-9]{40}$/.test(ownerAddress)) {
    return 0;
  }
  try {
    const data = encodeFunctionData({
      abi: ERC20_TRADE_ABI,
      functionName: 'allowance',
      args: [ownerAddress as `0x${string}`, spenderAddress as `0x${string}`],
    });
    const raw = await requestWithTimeout(
      prov,
      {
        method: 'eth_call',
        params: [{ to: tokenAddress, data }, 'latest'],
      },
      8000
    );
    const val = decodeFunctionResult({
      abi: ERC20_TRADE_ABI,
      functionName: 'allowance',
      data: raw,
    }) as bigint;
    const formatted = Number(formatUnits(val, decimals));
    return Number.isFinite(formatted) ? formatted : 0;
  } catch {
    return 0;
  }
}

function safeFormatDecimal(val: number | string | bigint, decimals: number): string {
  const safeDec = Number.isFinite(Number(decimals)) ? Math.min(78, Math.max(0, Math.floor(Number(decimals)))) : 18;
  return toSafeDecimalString(val, safeDec);
}

export async function approveErc20Spender(params: {
  from: string;
  tokenAddress: string;
  spenderAddress?: string;
  amountTokens: number;
  decimals?: number;
  provider?: Eip1193Provider | null;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect MetaMask, Trust Wallet, Binance Wallet, OKX, or WalletConnect first.');
  await switchToBscMainnet(prov);

  const decimals = Math.min(18, Math.max(0, Number(params.decimals ?? 18)));
  const spender = (params.spenderAddress || PANCAKESWAP_V2_ROUTER) as `0x${string}`;
  const approveAmount = parseUnits(safeFormatDecimal(params.amountTokens, decimals), decimals);

  const data = encodeFunctionData({
    abi: ERC20_TRADE_ABI,
    functionName: 'approve',
    args: [spender, approveAmount],
  });

  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          to: params.tokenAddress,
          data,
        },
      ],
    },
    120000,
    'Token approval transaction timed out. Check your wallet to approve or retry.'
  );
  return String(txHash);
}

async function fetchPublicBscReceipt(txHash: string): Promise<any | null> {
  const rpcs = [
    'https://bsc-dataseed.binance.org/',
    'https://bsc-dataseed1.defibit.io/',
    'https://bsc-rpc.publicnode.com',
  ];
  for (const rpc of rpcs) {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(rpc, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_getTransactionReceipt',
          params: [txHash],
        }),
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const json: any = await res.json();
      if (json?.result) return json.result;
    } catch {
      // Try next public RPC
    } finally {
      clearTimeout(t);
    }
  }
  return null;
}

export async function waitForTransactionConfirmation(
  txHash: string,
  provider?: Eip1193Provider | null,
  timeoutMs: number = 60_000
): Promise<any> {
  const prov = provider || getActiveWeb3Provider();
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    let receipt: any = null;
    if (prov) {
      receipt = await requestWithTimeout(
        prov,
        { method: 'eth_getTransactionReceipt', params: [txHash] },
        5000
      ).catch(() => null);
    }
    if (!receipt || !receipt.blockNumber) {
      receipt = await fetchPublicBscReceipt(txHash).catch(() => null);
    }
    if (receipt && receipt.blockNumber) {
      if (receipt.status === '0x0') {
        throw new Error('Transaction reverted on BNB Smart Chain Mainnet.');
      }
      return receipt;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return null;
}

export async function sendBnbTransfer(params: {
  from: string;
  to: string;
  amountBnb: number;
  provider?: Eip1193Provider | null;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect first.');
  await switchToBscMainnet(prov);

  const valueWei = parseEther(safeFormatDecimal(params.amountBnb, 18));
  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          to: params.to,
          value: '0x' + valueWei.toString(16),
        },
      ],
    },
    120000,
    'BNB transaction confirmation timed out in your wallet.'
  );
  return String(txHash);
}

export const WBNB_ABI = [
  {
    type: 'function',
    name: 'deposit',
    stateMutability: 'payable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'withdraw',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'wad', type: 'uint256' }],
    outputs: [],
  },
] as const;

const PANCAKE_SWAP_ETH_ABI = [
  {
    type: 'function',
    name: 'swapExactETHForTokensSupportingFeeOnTransferTokens',
    stateMutability: 'payable',
    inputs: [
      { name: 'amountOutMin', type: 'uint256' },
      { name: 'path', type: 'address[]' },
      { name: 'to', type: 'address' },
      { name: 'deadline', type: 'uint256' },
    ],
    outputs: [],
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

export type SwapProgressStage =
  | 'checking_allowance'
  | 'approving'
  | 'confirming_approve'
  | 'swapping'
  | 'submitted';

export async function executePancakeSwapBnbToToken(params: {
  from: string;
  tokenAddress: string;
  amountBnb: number;
  minTokensOut: number;
  tokenDecimals?: number;
  path?: string[];
  provider?: Eip1193Provider | null;
  onStatus?: (stage: SwapProgressStage, txHash?: string) => void;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect a supported BSC wallet first.');
  await switchToBscMainnet(prov);

  const valueWei = parseEther(safeFormatDecimal(params.amountBnb, 18));

  // Wrap BNB -> WBNB directly via WBNB.deposit()
  if (params.tokenAddress.toLowerCase() === WBNB_ADDRESS.toLowerCase()) {
    params.onStatus?.('swapping');
    const data = encodeFunctionData({
      abi: WBNB_ABI,
      functionName: 'deposit',
    });
    const txHash = await requestWithTimeout(
      prov,
      {
        method: 'eth_sendTransaction',
        params: [
          {
            from: params.from,
            to: WBNB_ADDRESS,
            value: '0x' + valueWei.toString(16),
            data,
          },
        ],
      },
      120000,
      'WBNB wrap transaction timed out in your wallet.'
    );
    params.onStatus?.('submitted', String(txHash));
    return String(txHash);
  }

  params.onStatus?.('swapping');
  const decimals = Math.min(18, Math.max(0, Number(params.tokenDecimals ?? 18)));
  const minOutWei = parseUnits(safeFormatDecimal(params.minTokensOut, decimals), decimals);
  const swapPath = (
    params.path && params.path.length >= 2 && params.path[0].toLowerCase() === WBNB_ADDRESS.toLowerCase()
      ? params.path
      : [WBNB_ADDRESS, params.tokenAddress]
  ) as `0x${string}`[];

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 900);
  const data = encodeFunctionData({
    abi: PANCAKE_SWAP_ETH_ABI,
    functionName: 'swapExactETHForTokensSupportingFeeOnTransferTokens',
    args: [minOutWei, swapPath, params.from as `0x${string}`, deadline],
  });

  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          to: PANCAKESWAP_V2_ROUTER,
          value: '0x' + valueWei.toString(16),
          data,
        },
      ],
    },
    120000,
    'Swap signature timed out in your wallet.'
  );
  params.onStatus?.('submitted', String(txHash));
  return String(txHash);
}

export async function executePancakeSwapTokenToBnb(params: {
  from: string;
  tokenAddress: string;
  amountTokens: number;
  minBnbOut: number;
  tokenDecimals?: number;
  path?: string[];
  provider?: Eip1193Provider | null;
  onStatus?: (stage: SwapProgressStage, txHash?: string) => void;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect a supported BSC wallet first.');
  await switchToBscMainnet(prov);

  const decimals = Math.min(18, Math.max(0, Number(params.tokenDecimals ?? 18)));
  const amountInWei = parseUnits(safeFormatDecimal(params.amountTokens, decimals), decimals);

  // Unwrap WBNB -> Native BNB directly via WBNB.withdraw(wad)
  if (params.tokenAddress.toLowerCase() === WBNB_ADDRESS.toLowerCase()) {
    params.onStatus?.('swapping');
    const data = encodeFunctionData({
      abi: WBNB_ABI,
      functionName: 'withdraw',
      args: [amountInWei],
    });
    const txHash = await requestWithTimeout(
      prov,
      {
        method: 'eth_sendTransaction',
        params: [
          {
            from: params.from,
            to: WBNB_ADDRESS,
            data,
          },
        ],
      },
      120000,
      'WBNB unwrap transaction timed out in your wallet.'
    );
    params.onStatus?.('submitted', String(txHash));
    return String(txHash);
  }

  params.onStatus?.('checking_allowance');
  const currentAllowance = await getErc20Allowance(
    params.tokenAddress,
    params.from,
    PANCAKESWAP_V2_ROUTER,
    decimals,
    prov
  );

  if (currentAllowance < params.amountTokens) {
    params.onStatus?.('approving');
    const approveTxHash = await approveErc20Spender({
      from: params.from,
      tokenAddress: params.tokenAddress,
      spenderAddress: PANCAKESWAP_V2_ROUTER,
      amountTokens: params.amountTokens,
      decimals,
      provider: prov,
    });
    params.onStatus?.('confirming_approve', approveTxHash);
    await waitForTransactionConfirmation(approveTxHash, prov, 90_000);
  }

  params.onStatus?.('swapping');
  const minOutWei = parseEther(safeFormatDecimal(params.minBnbOut, 18));
  const swapPath = (
    params.path &&
    params.path.length >= 2 &&
    params.path[params.path.length - 1].toLowerCase() === WBNB_ADDRESS.toLowerCase()
      ? params.path
      : [params.tokenAddress, WBNB_ADDRESS]
  ) as `0x${string}`[];

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 900);
  const data = encodeFunctionData({
    abi: PANCAKE_SWAP_ETH_ABI,
    functionName: 'swapExactTokensForETHSupportingFeeOnTransferTokens',
    args: [amountInWei, minOutWei, swapPath, params.from as `0x${string}`, deadline],
  });

  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          to: PANCAKESWAP_V2_ROUTER,
          data,
        },
      ],
    },
    120000,
    'Swap signature timed out in your wallet.'
  );
  params.onStatus?.('submitted', String(txHash));
  return String(txHash);
}

export async function executePancakeSwapTokenToToken(params: {
  from: string;
  fromTokenAddress: string;
  toTokenAddress: string;
  amountIn: number;
  minOut: number;
  fromDecimals?: number;
  toDecimals?: number;
  path?: string[];
  provider?: Eip1193Provider | null;
  onStatus?: (stage: SwapProgressStage, txHash?: string) => void;
}): Promise<string> {
  const fromNorm = params.fromTokenAddress.toLowerCase();
  const toNorm = params.toTokenAddress.toLowerCase();
  if (fromNorm === NATIVE_BNB_CONTRACT) {
    return executePancakeSwapBnbToToken({
      from: params.from,
      tokenAddress: params.toTokenAddress,
      amountBnb: params.amountIn,
      minTokensOut: params.minOut,
      tokenDecimals: params.toDecimals ?? 18,
      path: params.path,
      provider: params.provider,
      onStatus: params.onStatus,
    });
  }
  if (toNorm === NATIVE_BNB_CONTRACT) {
    return executePancakeSwapTokenToBnb({
      from: params.from,
      tokenAddress: params.fromTokenAddress,
      amountTokens: params.amountIn,
      minBnbOut: params.minOut,
      tokenDecimals: params.fromDecimals ?? 18,
      path: params.path,
      provider: params.provider,
      onStatus: params.onStatus,
    });
  }

  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect a supported BSC wallet first.');
  await switchToBscMainnet(prov);

  const fromDecimals = Math.min(18, Math.max(0, Number(params.fromDecimals ?? 18)));
  const toDecimals = Math.min(18, Math.max(0, Number(params.toDecimals ?? 18)));

  params.onStatus?.('checking_allowance');
  const currentAllowance = await getErc20Allowance(
    params.fromTokenAddress,
    params.from,
    PANCAKESWAP_V2_ROUTER,
    fromDecimals,
    prov
  );

  if (currentAllowance < params.amountIn) {
    params.onStatus?.('approving');
    const approveTxHash = await approveErc20Spender({
      from: params.from,
      tokenAddress: params.fromTokenAddress,
      spenderAddress: PANCAKESWAP_V2_ROUTER,
      amountTokens: params.amountIn,
      decimals: fromDecimals,
      provider: prov,
    });
    params.onStatus?.('confirming_approve', approveTxHash);
    await waitForTransactionConfirmation(approveTxHash, prov, 90_000);
  }

  params.onStatus?.('swapping');
  const amountInWei = parseUnits(safeFormatDecimal(params.amountIn, fromDecimals), fromDecimals);
  const minOutWei = parseUnits(safeFormatDecimal(params.minOut, toDecimals), toDecimals);
  const swapPath = (
    params.path && params.path.length >= 2
      ? params.path
      : [params.fromTokenAddress, WBNB_ADDRESS, params.toTokenAddress]
  ) as `0x${string}`[];

  const deadline = BigInt(Math.floor(Date.now() / 1000) + 900);
  const data = encodeFunctionData({
    abi: PANCAKE_SWAP_ETH_ABI,
    functionName: 'swapExactTokensForTokensSupportingFeeOnTransferTokens',
    args: [amountInWei, minOutWei, swapPath, params.from as `0x${string}`, deadline],
  });

  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          to: PANCAKESWAP_V2_ROUTER,
          data,
        },
      ],
    },
    120000,
    'Swap signature timed out in your wallet.'
  );
  params.onStatus?.('submitted', String(txHash));
  return String(txHash);
}

export async function deployBep20Contract(params: {
  from: string;
  abi: readonly any[];
  bytecode: `0x${string}`;
  name: string;
  symbol: string;
  decimals: number;
  initialSupplyWhole: string | number;
  provider?: Eip1193Provider | null;
}): Promise<string> {
  const prov = params.provider || getActiveWeb3Provider();
  if (!prov) throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect first.');
  await switchToBscMainnet(prov);

  const data = encodeDeployData({
    abi: params.abi,
    bytecode: params.bytecode,
    args: [params.name, params.symbol, params.decimals, BigInt(Math.floor(Number(params.initialSupplyWhole)))],
  });

  const txHash = await requestWithTimeout(
    prov,
    {
      method: 'eth_sendTransaction',
      params: [
        {
          from: params.from,
          data,
        },
      ],
    },
    120000,
    'Contract deployment signature timed out in your wallet.'
  );
  return String(txHash);
}
