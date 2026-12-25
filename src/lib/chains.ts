// Canonical Multichain Network Registry for SIMPLE 2X
// Covers Ethereum, BNB Smart Chain, Polygon, Base, Arbitrum, Optimism, Avalanche, Solana
// Plus testnets for safe pre-production verification.

export type ChainFamily = 'evm' | 'solana';

export interface ChainNativeCurrency {
  name: string;
  symbol: string;
  decimals: number;
  wrappedAddress?: string;
  coingeckoId: string;
}

export interface MultichainNetwork {
  id: string; // canonical key e.g. 'ethereum', 'bsc', 'solana'
  chainId: number; // EVM numeric chainId; Solana uses LI.FI chainId 1151111081099710 (or 103 for devnet)
  chainIdHex: string; // EVM hex chainId; '' for Solana
  name: string;
  shortName: string;
  family: ChainFamily;
  isTestnet: boolean;
  nativeCurrency: ChainNativeCurrency;
  rpcEnvKey: string;
  defaultRpcUrls: string[];
  explorerUrl: string;
  explorerName: string;
  tokenStandard: 'ERC-20' | 'BEP-20' | 'SPL';
  dexScreenerSlug: string;
  geckoTerminalSlug: string;
  zeroXSupported: boolean;
  lifiSupported: boolean;
  jupiterSupported: boolean;
  pancakeV2Supported: boolean;
  colorHex: string;
  badgeText: string;
  popularTokens: Array<{
    address: string;
    symbol: string;
    name: string;
    decimals: number;
    category: string;
    isNative?: boolean;
  }>;
}

export const SOLANA_MAINNET_CHAIN_ID = 1151111081099710;
export const SOLANA_DEVNET_CHAIN_ID = 103;
export const NATIVE_TOKEN_ADDRESS = 'native';
export const ZEROX_NATIVE_TOKEN = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
export const SOLANA_NATIVE_MINT = 'So11111111111111111111111111111111111111112';

export const MULTICHAIN_NETWORKS: MultichainNetwork[] = [
  {
    id: 'ethereum',
    chainId: 1,
    chainIdHex: '0x1',
    name: 'Ethereum Mainnet',
    shortName: 'Ethereum',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
      wrappedAddress: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      coingeckoId: 'ethereum',
    },
    rpcEnvKey: 'ETHEREUM_RPC_URL',
    defaultRpcUrls: [
      'https://ethereum-rpc.publicnode.com',
      'https://cloudflare-eth.com',
      'https://rpc.ankr.com/eth',
    ],
    explorerUrl: 'https://etherscan.io',
    explorerName: 'Etherscan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'ethereum',
    geckoTerminalSlug: 'eth',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#627EEA',
    badgeText: 'ETH',
    popularTokens: [
      { address: 'native', symbol: 'ETH', name: 'Ether', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', name: 'Tether USD', decimals: 6, category: 'Stablecoin' },
      { address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', symbol: 'WBTC', name: 'Wrapped BTC', decimals: 8, category: 'Wrapped Assets' },
      { address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', symbol: 'UNI', name: 'Uniswap', decimals: 18, category: 'DeFi / DEX' },
      { address: '0x514910771AF9Ca656af840dff83E8264EcF986CA', symbol: 'LINK', name: 'Chainlink', decimals: 18, category: 'Infrastructure' },
      { address: '0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9', symbol: 'AAVE', name: 'Aave', decimals: 18, category: 'DeFi / DEX' },
    ],
  },
  {
    id: 'bsc',
    chainId: 56,
    chainIdHex: '0x38',
    name: 'BNB Smart Chain',
    shortName: 'BSC',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'BNB',
      symbol: 'BNB',
      decimals: 18,
      wrappedAddress: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
      coingeckoId: 'binancecoin',
    },
    rpcEnvKey: 'BNB_RPC_URL',
    defaultRpcUrls: [
      'https://bsc-dataseed.binance.org/',
      'https://bsc-rpc.publicnode.com',
      'https://bsc-dataseed1.defibit.io/',
    ],
    explorerUrl: 'https://bscscan.com',
    explorerName: 'BscScan',
    tokenStandard: 'BEP-20',
    dexScreenerSlug: 'bsc',
    geckoTerminalSlug: 'bsc',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: true,
    colorHex: '#F3BA2F',
    badgeText: 'BSC',
    popularTokens: [
      { address: 'native', symbol: 'BNB', name: 'BNB', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0x55d398326f99059fF775485246999027B3197955', symbol: 'USDT', name: 'Tether USD', decimals: 18, category: 'Stablecoin' },
      { address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', symbol: 'USDC', name: 'USD Coin', decimals: 18, category: 'Stablecoin' },
      { address: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', symbol: 'WBNB', name: 'Wrapped BNB', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82', symbol: 'CAKE', name: 'PancakeSwap', decimals: 18, category: 'DeFi / DEX' },
      { address: '0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c', symbol: 'BTCB', name: 'Bitcoin BEP2', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x2170Ed0880ac9A755fd29B2688956BD959F933F8', symbol: 'ETH', name: 'Ethereum Token', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x4B0F1812e5Df2A09796481Ff14017e6005508003', symbol: 'TWT', name: 'Trust Wallet', decimals: 18, category: 'Payments' },
    ],
  },
  {
    id: 'polygon',
    chainId: 137,
    chainIdHex: '0x89',
    name: 'Polygon',
    shortName: 'Polygon',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'POL',
      symbol: 'POL',
      decimals: 18,
      wrappedAddress: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270',
      coingeckoId: 'polygon-ecosystem-token',
    },
    rpcEnvKey: 'POLYGON_RPC_URL',
    defaultRpcUrls: [
      'https://polygon-bor-rpc.publicnode.com',
      'https://polygon-rpc.com',
    ],
    explorerUrl: 'https://polygonscan.com',
    explorerName: 'PolygonScan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'polygon',
    geckoTerminalSlug: 'polygon_pos',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#8247E5',
    badgeText: 'POL',
    popularTokens: [
      { address: 'native', symbol: 'POL', name: 'POL', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', symbol: 'USDT', name: 'Tether USD', decimals: 6, category: 'Stablecoin' },
      { address: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', symbol: 'WBTC', name: 'Wrapped BTC', decimals: 8, category: 'Wrapped Assets' },
      { address: '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270', symbol: 'WPOL', name: 'Wrapped POL', decimals: 18, category: 'Wrapped Assets' },
    ],
  },
  {
    id: 'base',
    chainId: 8453,
    chainIdHex: '0x2105',
    name: 'Base',
    shortName: 'Base',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
      wrappedAddress: '0x4200000000000000000000000000000000000006',
      coingeckoId: 'ethereum',
    },
    rpcEnvKey: 'BASE_RPC_URL',
    defaultRpcUrls: [
      'https://mainnet.base.org',
      'https://base-rpc.publicnode.com',
    ],
    explorerUrl: 'https://basescan.org',
    explorerName: 'BaseScan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'base',
    geckoTerminalSlug: 'base',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#0052FF',
    badgeText: 'BASE',
    popularTokens: [
      { address: 'native', symbol: 'ETH', name: 'Ether', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: '0x4200000000000000000000000000000000000006', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x940181a94A35A4569E4529A3CDfB74e38FD98631', symbol: 'AERO', name: 'Aerodrome', decimals: 18, category: 'DeFi / DEX' },
      { address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf', symbol: 'cbBTC', name: 'Coinbase Wrapped BTC', decimals: 8, category: 'Wrapped Assets' },
    ],
  },
  {
    id: 'arbitrum',
    chainId: 42161,
    chainIdHex: '0xa4b1',
    name: 'Arbitrum One',
    shortName: 'Arbitrum',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
      wrappedAddress: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
      coingeckoId: 'ethereum',
    },
    rpcEnvKey: 'ARBITRUM_RPC_URL',
    defaultRpcUrls: [
      'https://arb1.arbitrum.io/rpc',
      'https://arbitrum-one-rpc.publicnode.com',
    ],
    explorerUrl: 'https://arbiscan.io',
    explorerName: 'Arbiscan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'arbitrum',
    geckoTerminalSlug: 'arbitrum',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#28A0F0',
    badgeText: 'ARB',
    popularTokens: [
      { address: 'native', symbol: 'ETH', name: 'Ether', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', symbol: 'USDT', name: 'Tether USD', decimals: 6, category: 'Stablecoin' },
      { address: '0x912CE59144191C1204E64559FE8253a0e49E6548', symbol: 'ARB', name: 'Arbitrum', decimals: 18, category: 'Layer 2' },
      { address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f', symbol: 'WBTC', name: 'Wrapped BTC', decimals: 8, category: 'Wrapped Assets' },
    ],
  },
  {
    id: 'optimism',
    chainId: 10,
    chainIdHex: '0xa',
    name: 'Optimism',
    shortName: 'Optimism',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
      wrappedAddress: '0x4200000000000000000000000000000000000006',
      coingeckoId: 'ethereum',
    },
    rpcEnvKey: 'OPTIMISM_RPC_URL',
    defaultRpcUrls: [
      'https://mainnet.optimism.io',
      'https://optimism-rpc.publicnode.com',
    ],
    explorerUrl: 'https://optimistic.etherscan.io',
    explorerName: 'Optimistic Etherscan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'optimism',
    geckoTerminalSlug: 'optimism',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#FF0420',
    badgeText: 'OP',
    popularTokens: [
      { address: 'native', symbol: 'ETH', name: 'Ether', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58', symbol: 'USDT', name: 'Tether USD', decimals: 6, category: 'Stablecoin' },
      { address: '0x4200000000000000000000000000000000000042', symbol: 'OP', name: 'Optimism', decimals: 18, category: 'Layer 2' },
      { address: '0x4200000000000000000000000000000000000006', symbol: 'WETH', name: 'Wrapped Ether', decimals: 18, category: 'Wrapped Assets' },
    ],
  },
  {
    id: 'avalanche',
    chainId: 43114,
    chainIdHex: '0xa86a',
    name: 'Avalanche C-Chain',
    shortName: 'Avalanche',
    family: 'evm',
    isTestnet: false,
    nativeCurrency: {
      name: 'Avalanche',
      symbol: 'AVAX',
      decimals: 18,
      wrappedAddress: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7',
      coingeckoId: 'avalanche-2',
    },
    rpcEnvKey: 'AVALANCHE_RPC_URL',
    defaultRpcUrls: [
      'https://api.avax.network/ext/bc/C/rpc',
      'https://avalanche-c-chain-rpc.publicnode.com',
    ],
    explorerUrl: 'https://snowtrace.io',
    explorerName: 'Snowtrace',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'avalanche',
    geckoTerminalSlug: 'avax',
    zeroXSupported: true,
    lifiSupported: true,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#E84142',
    badgeText: 'AVAX',
    popularTokens: [
      { address: 'native', symbol: 'AVAX', name: 'Avalanche', decimals: 18, category: 'Layer 1', isNative: true },
      { address: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', symbol: 'USDT', name: 'Tether USD', decimals: 6, category: 'Stablecoin' },
      { address: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', symbol: 'WAVAX', name: 'Wrapped AVAX', decimals: 18, category: 'Wrapped Assets' },
      { address: '0x6e84a6216eA6dACC71eE8E6b0a5B7322EEbC0fDd', symbol: 'JOE', name: 'Trader Joe', decimals: 18, category: 'DeFi / DEX' },
    ],
  },
  {
    id: 'solana',
    chainId: SOLANA_MAINNET_CHAIN_ID,
    chainIdHex: '',
    name: 'Solana',
    shortName: 'Solana',
    family: 'solana',
    isTestnet: false,
    nativeCurrency: {
      name: 'Solana',
      symbol: 'SOL',
      decimals: 9,
      wrappedAddress: SOLANA_NATIVE_MINT,
      coingeckoId: 'solana',
    },
    rpcEnvKey: 'SOLANA_RPC_URL',
    defaultRpcUrls: [
      'https://api.mainnet-beta.solana.com',
      'https://solana-rpc.publicnode.com',
    ],
    explorerUrl: 'https://solscan.io',
    explorerName: 'Solscan',
    tokenStandard: 'SPL',
    dexScreenerSlug: 'solana',
    geckoTerminalSlug: 'solana',
    zeroXSupported: false,
    lifiSupported: true,
    jupiterSupported: true,
    pancakeV2Supported: false,
    colorHex: '#14F195',
    badgeText: 'SOL',
    popularTokens: [
      { address: SOLANA_NATIVE_MINT, symbol: 'SOL', name: 'Solana', decimals: 9, category: 'Layer 1', isNative: true },
      { address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', decimals: 6, category: 'Stablecoin' },
      { address: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether USD', decimals: 6, category: 'Stablecoin' },
      { address: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', decimals: 6, category: 'DeFi / DEX' },
      { address: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', symbol: 'RAY', name: 'Raydium', decimals: 6, category: 'DeFi / DEX' },
      { address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', decimals: 5, category: 'Community' },
    ],
  },
];

export const TESTNET_NETWORKS: MultichainNetwork[] = [
  {
    id: 'sepolia',
    chainId: 11155111,
    chainIdHex: '0xaa36a7',
    name: 'Ethereum Sepolia Testnet',
    shortName: 'Sepolia',
    family: 'evm',
    isTestnet: true,
    nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18, coingeckoId: 'ethereum' },
    rpcEnvKey: 'SEPOLIA_RPC_URL',
    defaultRpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
    explorerUrl: 'https://sepolia.etherscan.io',
    explorerName: 'Sepolia Etherscan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'ethereum',
    geckoTerminalSlug: 'eth',
    zeroXSupported: false,
    lifiSupported: false,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#627EEA',
    badgeText: 'SEP',
    popularTokens: [
      { address: 'native', symbol: 'ETH', name: 'Sepolia Ether', decimals: 18, category: 'Testnet', isNative: true },
    ],
  },
  {
    id: 'bsc-testnet',
    chainId: 97,
    chainIdHex: '0x61',
    name: 'BNB Smart Chain Testnet',
    shortName: 'BSC Testnet',
    family: 'evm',
    isTestnet: true,
    nativeCurrency: { name: 'Testnet BNB', symbol: 'tBNB', decimals: 18, coingeckoId: 'binancecoin' },
    rpcEnvKey: 'BSC_TESTNET_RPC_URL',
    defaultRpcUrls: ['https://data-seed-prebsc-1-s1.binance.org:8545/'],
    explorerUrl: 'https://testnet.bscscan.com',
    explorerName: 'Testnet BscScan',
    tokenStandard: 'BEP-20',
    dexScreenerSlug: 'bsc',
    geckoTerminalSlug: 'bsc',
    zeroXSupported: false,
    lifiSupported: false,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#F3BA2F',
    badgeText: 'tBSC',
    popularTokens: [
      { address: 'native', symbol: 'tBNB', name: 'Testnet BNB', decimals: 18, category: 'Testnet', isNative: true },
    ],
  },
  {
    id: 'base-sepolia',
    chainId: 84532,
    chainIdHex: '0x14a34',
    name: 'Base Sepolia Testnet',
    shortName: 'Base Sepolia',
    family: 'evm',
    isTestnet: true,
    nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18, coingeckoId: 'ethereum' },
    rpcEnvKey: 'BASE_SEPOLIA_RPC_URL',
    defaultRpcUrls: ['https://sepolia.base.org'],
    explorerUrl: 'https://sepolia.basescan.org',
    explorerName: 'Base Sepolia Scan',
    tokenStandard: 'ERC-20',
    dexScreenerSlug: 'base',
    geckoTerminalSlug: 'base',
    zeroXSupported: false,
    lifiSupported: false,
    jupiterSupported: false,
    pancakeV2Supported: false,
    colorHex: '#0052FF',
    badgeText: 'tBASE',
    popularTokens: [
      { address: 'native', symbol: 'ETH', name: 'Base Sepolia Ether', decimals: 18, category: 'Testnet', isNative: true },
    ],
  },
];

export const ALL_SUPPORTED_NETWORKS: MultichainNetwork[] = [
  ...MULTICHAIN_NETWORKS,
  ...TESTNET_NETWORKS,
];

export const EVM_MAINNET_CHAIN_IDS = MULTICHAIN_NETWORKS.filter((n) => n.family === 'evm').map(
  (n) => n.chainId
);

export function getNetworkByChainId(chainId: number | string | null | undefined): MultichainNetwork | undefined {
  if (chainId === null || chainId === undefined || chainId === '') return undefined;
  const raw = String(chainId).trim().toLowerCase();
  if (raw === 'solana' || raw === 'sol') {
    return MULTICHAIN_NETWORKS.find((n) => n.id === 'solana');
  }
  const byId = ALL_SUPPORTED_NETWORKS.find((n) => n.id === raw);
  if (byId) return byId;
  const num = Number(raw);
  if (Number.isFinite(num)) {
    return ALL_SUPPORTED_NETWORKS.find((n) => n.chainId === num);
  }
  return undefined;
}

export function getDexScreenerChainBySlug(slug?: string): MultichainNetwork | undefined {
  if (!slug) return undefined;
  const s = slug.toLowerCase();
  return MULTICHAIN_NETWORKS.find((n) => n.dexScreenerSlug === s);
}

export function isValidSolanaAddress(address: string | null | undefined): boolean {
  const s = String(address || '').trim();
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

export function isValidAddressForNetwork(address: string | null | undefined, network: MultichainNetwork): boolean {
  const s = String(address || '').trim();
  if (!s) return false;
  if (s.toLowerCase() === 'native') return true;
  if (network.family === 'solana') return isValidSolanaAddress(s);
  return /^0x[a-fA-F0-9]{40}$/.test(s);
}

export function isValidTxHashForNetwork(txHash: string | null | undefined, network: MultichainNetwork): boolean {
  const s = String(txHash || '').trim();
  if (network.family === 'solana') {
    return /^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(s);
  }
  return /^0x[a-fA-F0-9]{64}$/.test(s);
}

export function getExplorerTxUrl(network: MultichainNetwork, txHash: string): string {
  const clean = encodeURIComponent(txHash.trim());
  return `${network.explorerUrl.replace(/\/$/, '')}/tx/${clean}`;
}

export function getExplorerAddressUrl(network: MultichainNetwork, address: string): string {
  const clean = encodeURIComponent(address.trim());
  if (network.family === 'solana') {
    return `${network.explorerUrl.replace(/\/$/, '')}/account/${clean}`;
  }
  return `${network.explorerUrl.replace(/\/$/, '')}/address/${clean}`;
}

export function getExplorerTokenUrl(network: MultichainNetwork, address: string): string {
  const clean = encodeURIComponent(address.trim());
  return `${network.explorerUrl.replace(/\/$/, '')}/token/${clean}`;
}

export function getChainRpcUrls(network: MultichainNetwork, env?: any): string[] {
  const envUrl = env?.[network.rpcEnvKey] ? String(env[network.rpcEnvKey]).trim() : '';
  const list: string[] = [];
  if (envUrl && envUrl.startsWith('https://')) {
    list.push(envUrl);
  }
  // Optional Alchemy auto-construction when ALCHEMY_API_KEY is configured server-side
  const alchemyKey = env?.ALCHEMY_API_KEY ? String(env.ALCHEMY_API_KEY).trim() : '';
  if (alchemyKey) {
    const alchemySubdomain: Record<string, string> = {
      ethereum: 'eth-mainnet',
      polygon: 'polygon-mainnet',
      base: 'base-mainnet',
      arbitrum: 'arb-mainnet',
      optimism: 'opt-mainnet',
      sepolia: 'eth-sepolia',
      'base-sepolia': 'base-sepolia',
    };
    const sub = alchemySubdomain[network.id];
    if (sub) list.push(`https://${sub}.g.alchemy.com/v2/${alchemyKey}`);
  }
  return Array.from(new Set([...list, ...network.defaultRpcUrls]));
}
