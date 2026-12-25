// Browser-only Reown / WalletConnect AppKit initialization for SIMPLE 2X
// Never imports or executes browser-dependent wallet libraries during Astro SSR.

export const BSC_CHAIN_ID = 56;
export const REOWN_ALLOWED_PRODUCTION_DOMAIN = 'intercooler-service.pages.dev';

let activeReownProvider: any | null = null;

function withTimeout<T>(promise: Promise<T>, ms: number, msg: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(msg)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

function unlockBodyScrollAndModals() {
  if (typeof document === 'undefined') return;
  try {
    document.body.style.removeProperty('overflow');
    document.body.style.removeProperty('overflow-y');
    document.body.style.removeProperty('pointer-events');
    document.body.style.removeProperty('touch-action');
    document.documentElement.style.removeProperty('overflow');
    document.documentElement.style.removeProperty('overflow-y');
    document.documentElement.style.removeProperty('pointer-events');
    document.documentElement.style.removeProperty('touch-action');
    document.querySelectorAll('w3m-modal, wcm-modal, appkit-modal').forEach((node) => {
      try {
        if ((node as any).open !== undefined) (node as any).open = false;
        node.remove();
      } catch {}
    });
  } catch {}
}

function cleanProjectId(value: unknown): string {
  const raw = String(value || '').trim();
  if (!raw || raw.includes('YOUR_') || raw.includes('REPLACE_WITH') || raw === 'undefined' || raw === 'null') {
    return '';
  }
  return raw;
}

/**
 * Resolves the Reown / WalletConnect Project ID consistently from
 * import.meta.env.VITE_WALLET_CONNECT_PROJECT_ID (with browser runtime config fallback if needed).
 */
export function getReownProjectId(explicitProjectId?: string): string {
  const buildTimeId = cleanProjectId(import.meta.env?.VITE_WALLET_CONNECT_PROJECT_ID);
  if (buildTimeId) return buildTimeId;

  const explicitId = cleanProjectId(explicitProjectId);
  if (explicitId) return explicitId;

  if (typeof window !== 'undefined') {
    const runtimeCfg = (window as any).__TRADE_CONFIG__ || (window as any).__INTERCOOLER_CONFIG__;
    const runtimeId = cleanProjectId(runtimeCfg?.walletConnectProjectId);
    if (runtimeId) return runtimeId;
  }

  return '';
}

export function requireReownProjectId(explicitProjectId?: string): string {
  const projectId = getReownProjectId(explicitProjectId);
  if (!projectId) {
    throw new Error(
      'Reown / WalletConnect Project ID is missing (VITE_WALLET_CONNECT_PROJECT_ID). ' +
        'Verify VITE_WALLET_CONNECT_PROJECT_ID is set in Cloudflare Pages Environment Variables and trigger a fresh production deployment.'
    );
  }
  return projectId;
}

export async function initReownWalletProvider(explicitProjectId?: string): Promise<any> {
  if (typeof window === 'undefined') {
    throw new Error('Reown / WalletConnect can only be initialized in the browser.');
  }

  const projectId = requireReownProjectId(explicitProjectId);
  const origin = window.location.origin;

  // Dynamic import ensures @walletconnect/ethereum-provider & @reown/appkit are never loaded during Astro SSR.
  const { EthereumProvider } = await withTimeout(
    import('@walletconnect/ethereum-provider'),
    15000,
    'Loading WalletConnect module timed out. Check your internet connection and retry.'
  );

  if (activeReownProvider) {
    try {
      if (activeReownProvider.session && activeReownProvider.accounts?.length > 0) {
        return activeReownProvider;
      }
      await withTimeout(
        Promise.resolve(activeReownProvider.disconnect?.()),
        4000,
        'Previous WalletConnect session cleanup timed out.'
      );
    } catch {
      // Proceed to re-initialize a fresh Reown session
    }
    activeReownProvider = null;
  }

  try {
    const wcProvider = await withTimeout(
      EthereumProvider.init({
        projectId,
        chains: [BSC_CHAIN_ID],
        optionalChains: [1, 56, 137, 8453, 42161, 10, 43114],
        showQrModal: true,
        rpcMap: {
          1: 'https://ethereum-rpc.publicnode.com',
          56: 'https://bsc-dataseed.binance.org/',
          137: 'https://polygon-bor-rpc.publicnode.com',
          8453: 'https://mainnet.base.org',
          42161: 'https://arb1.arbitrum.io/rpc',
          10: 'https://mainnet.optimism.io',
          43114: 'https://api.avax.network/ext/bc/C/rpc',
        },
        metadata: {
          name: 'SIMPLE 2X',
          description: 'SIMPLE 2X — Multichain Web3 Marketplace, Trading Terminal & Wallet',
          url: origin,
          icons: [`${origin}/images/intercooler-emblem.jpg`],
        },
      }),
      20000,
      'WalletConnect relay initialization timed out. Retry or open inside MetaMask / Trust Wallet.'
    );

    await withTimeout(
      wcProvider.connect(),
      120000,
      'WalletConnect pairing timed out before approval.'
    );
    activeReownProvider = wcProvider;
    return wcProvider;
  } catch (err: any) {
    unlockBodyScrollAndModals();
    const msg = String(err?.message || err || '');
    const lower = msg.toLowerCase();

    if (lower.includes('user rejected') || lower.includes('user closed') || lower.includes('cancelled')) {
      throw new Error('WalletConnect connection was cancelled before approval.');
    }
    if (lower.includes('unauthorized') || lower.includes('origin') || lower.includes('domain') || lower.includes('403')) {
      throw new Error(
        `Reown rejected origin (${window.location.host}). Ensure ${REOWN_ALLOWED_PRODUCTION_DOMAIN} is listed in Allowed Domains at cloud.reown.com for Project ID ${projectId.slice(0, 6)}...`
      );
    }
    if (lower.includes('project id') || lower.includes('invalid project')) {
      throw new Error(
        'Invalid Reown Project ID in VITE_WALLET_CONNECT_PROJECT_ID. Confirm the Project ID in Cloudflare Pages and cloud.reown.com.'
      );
    }

    throw new Error(msg || 'Failed to initialize Reown / WalletConnect modal. Please try again or use MetaMask.');
  }
}

export async function disconnectReownWalletProvider(): Promise<void> {
  unlockBodyScrollAndModals();
  if (typeof window === 'undefined' || !activeReownProvider) return;
  try {
    await withTimeout(
      Promise.resolve(activeReownProvider.disconnect?.()),
      4000,
      'WalletConnect disconnect timeout'
    );
  } catch {
    // Ignore disconnect errors on stale sessions
  } finally {
    activeReownProvider = null;
  }
}
