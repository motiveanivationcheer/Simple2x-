// Unified Database & Cloudflare Environment Resolver for INTERCOOLER & SERVICE
// Supports Cloudflare runtime bindings + Node SQLite dev adapter seamlessly.
// Preserves all existing user records and tables via idempotent additive migrations.
import {
  PLATFORM_FEE_PERCENT,
  DEFAULT_COIN_CREATION_FEE_BNB,
} from '../server/fees';
import {
  BSC_CHAIN_ID,
  DEFAULT_BNB_RPC_URL,
  BSC_EXPLORER_URL,
  DEFAULT_REQUIRED_CONFIRMATIONS,
  WBNB_ADDRESS,
  USDT_BSC_ADDRESS,
  isValidEvmAddress,
  isValidSafeRpcUrl,
} from './bnb';
import {
  DEFAULT_TELEGRAM_COMMUNITY_URL,
  DEFAULT_WHATSAPP_COMMUNITY_URL,
  getSafeCommunityHref,
} from '../utils/communityLinks';

export interface ServerRuntimeEnv {
  DB?: any;
  PROOF_STORAGE?: any;
  PROOFS?: any;
  ADMIN_EMAILS: string;
  CLOUDINARY_CLOUD_NAME: string;
  CLOUDINARY_API_KEY: string;
  CLOUDINARY_API_SECRET: string;
  FIREBASE_PROJECT_ID: string;
  BNB_RPC_URL: string;
  BNB_RECEIVING_WALLET: string;
  BNB_CHAIN_ID: string;
  WALLETCONNECT_PROJECT_ID: string;
  PUBLIC_BNB_CHAIN_ID: string;
  PUBLIC_BNB_RECEIVING_WALLET: string;
  PUBLIC_WALLETCONNECT_PROJECT_ID: string;
  PUBLIC_THIRDWEB_CLIENT_ID: string;
  THIRDWEB_SECRET_KEY: string;
  DEVELOPER_TREASURY_ADDRESS: string;
  THIRDWEB_PROJECT_WALLET_ADDRESS: string;
  VITE_GOOGLE_MAPS_API_KEY: string;
  GOOGLE_MAPS_API_KEY: string;
  [key: string]: any;
}

export function resolveServerEnv(localsOrEnv?: any): ServerRuntimeEnv {
  const runtimeEnv = (localsOrEnv as any)?.runtime?.env || localsOrEnv || {};
  const procEnv = typeof process !== 'undefined' ? process.env : {};

  const rpcUrl = String(
    runtimeEnv.BNB_RPC_URL ||
      procEnv.BNB_RPC_URL ||
      import.meta.env?.BNB_RPC_URL ||
      DEFAULT_BNB_RPC_URL
  ).trim();

  const receivingWallet = String(
    runtimeEnv.BNB_RECEIVING_WALLET ||
      procEnv.BNB_RECEIVING_WALLET ||
      runtimeEnv.PUBLIC_BNB_RECEIVING_WALLET ||
      procEnv.PUBLIC_BNB_RECEIVING_WALLET ||
      ''
  ).trim();

  const chainId = String(
    runtimeEnv.BNB_CHAIN_ID ||
      procEnv.BNB_CHAIN_ID ||
      runtimeEnv.PUBLIC_BNB_CHAIN_ID ||
      procEnv.PUBLIC_BNB_CHAIN_ID ||
      BSC_CHAIN_ID
  ).trim();

  const wcProjectId = String(
    runtimeEnv.VITE_WALLET_CONNECT_PROJECT_ID ||
      procEnv.VITE_WALLET_CONNECT_PROJECT_ID ||
      import.meta.env?.VITE_WALLET_CONNECT_PROJECT_ID ||
      runtimeEnv.VITE_WALLETCONNECT_PROJECT_ID ||
      procEnv.VITE_WALLETCONNECT_PROJECT_ID ||
      runtimeEnv.VITE_PROJECT_ID ||
      procEnv.VITE_PROJECT_ID ||
      runtimeEnv.WALLETCONNECT_PROJECT_ID ||
      procEnv.WALLETCONNECT_PROJECT_ID ||
      runtimeEnv.PUBLIC_WALLETCONNECT_PROJECT_ID ||
      procEnv.PUBLIC_WALLETCONNECT_PROJECT_ID ||
      ''
  ).trim();

  return {
    ...runtimeEnv,
    ADMIN_EMAILS: String(
      runtimeEnv.ADMIN_EMAILS ||
        procEnv.ADMIN_EMAILS ||
        import.meta.env?.ADMIN_EMAILS ||
        'bunnysusanfabio@gmail.com'
    ).trim(),
    PUBLIC_CLOUDINARY_CLOUD_NAME: String(
      runtimeEnv.PUBLIC_CLOUDINARY_CLOUD_NAME ||
        procEnv.PUBLIC_CLOUDINARY_CLOUD_NAME ||
        import.meta.env?.PUBLIC_CLOUDINARY_CLOUD_NAME ||
        runtimeEnv.CLOUDINARY_CLOUD_NAME ||
        procEnv.CLOUDINARY_CLOUD_NAME ||
        'yojvb8cn'
    ).trim(),
    CLOUDINARY_CLOUD_NAME: String(
      runtimeEnv.CLOUDINARY_CLOUD_NAME ||
        procEnv.CLOUDINARY_CLOUD_NAME ||
        runtimeEnv.PUBLIC_CLOUDINARY_CLOUD_NAME ||
        procEnv.PUBLIC_CLOUDINARY_CLOUD_NAME ||
        import.meta.env?.PUBLIC_CLOUDINARY_CLOUD_NAME ||
        'yojvb8cn'
    ).trim(),
    CLOUDINARY_API_KEY: String(
      runtimeEnv.CLOUDINARY_API_KEY ||
        procEnv.CLOUDINARY_API_KEY ||
        ''
    ).trim(),
    CLOUDINARY_API_SECRET: String(
      runtimeEnv.CLOUDINARY_API_SECRET ||
        procEnv.CLOUDINARY_API_SECRET ||
        ''
    ).trim(),
    FIREBASE_PROJECT_ID: String(
      runtimeEnv.FIREBASE_PROJECT_ID ||
        procEnv.FIREBASE_PROJECT_ID ||
        import.meta.env?.FIREBASE_PROJECT_ID ||
        'cdsure-c360f'
    ).trim(),
    FIREBASE_API_KEY: String(
      runtimeEnv.FIREBASE_API_KEY ||
        procEnv.FIREBASE_API_KEY ||
        runtimeEnv.VITE_FIREBASE_API_KEY ||
        procEnv.VITE_FIREBASE_API_KEY ||
        import.meta.env?.VITE_FIREBASE_API_KEY ||
        ''
    ).trim(),
    BNB_RPC_URL: isValidSafeRpcUrl(rpcUrl) ? rpcUrl : DEFAULT_BNB_RPC_URL,
    BNB_RECEIVING_WALLET: isValidEvmAddress(receivingWallet) ? receivingWallet : '',
    BNB_CHAIN_ID: chainId || String(BSC_CHAIN_ID),
    WALLETCONNECT_PROJECT_ID: wcProjectId,
    PUBLIC_BNB_CHAIN_ID: chainId || String(BSC_CHAIN_ID),
    PUBLIC_BNB_RECEIVING_WALLET: isValidEvmAddress(receivingWallet) ? receivingWallet : '',
    PUBLIC_WALLETCONNECT_PROJECT_ID: wcProjectId,
    VITE_GOOGLE_MAPS_API_KEY: String(
      runtimeEnv.VITE_GOOGLE_MAPS_API_KEY ||
        procEnv.VITE_GOOGLE_MAPS_API_KEY ||
        import.meta.env?.VITE_GOOGLE_MAPS_API_KEY ||
        runtimeEnv.GOOGLE_MAPS_API_KEY ||
        procEnv.GOOGLE_MAPS_API_KEY ||
        ''
    ).trim(),
    GOOGLE_MAPS_API_KEY: String(
      runtimeEnv.GOOGLE_MAPS_API_KEY ||
        procEnv.GOOGLE_MAPS_API_KEY ||
        runtimeEnv.VITE_GOOGLE_MAPS_API_KEY ||
        procEnv.VITE_GOOGLE_MAPS_API_KEY ||
        import.meta.env?.VITE_GOOGLE_MAPS_API_KEY ||
        ''
    ).trim(),
    ZEROX_API_KEY: String(runtimeEnv.ZEROX_API_KEY || procEnv.ZEROX_API_KEY || '').trim(),
    LIFI_API_KEY: String(runtimeEnv.LIFI_API_KEY || procEnv.LIFI_API_KEY || '').trim(),
    COINGECKO_API_KEY: String(runtimeEnv.COINGECKO_API_KEY || procEnv.COINGECKO_API_KEY || '').trim(),
    ALCHEMY_API_KEY: String(runtimeEnv.ALCHEMY_API_KEY || procEnv.ALCHEMY_API_KEY || '').trim(),
    MORALIS_API_KEY: String(runtimeEnv.MORALIS_API_KEY || procEnv.MORALIS_API_KEY || '').trim(),
    BIRDEYE_API_KEY: String(runtimeEnv.BIRDEYE_API_KEY || procEnv.BIRDEYE_API_KEY || '').trim(),
    ETHEREUM_RPC_URL: String(runtimeEnv.ETHEREUM_RPC_URL || procEnv.ETHEREUM_RPC_URL || '').trim(),
    POLYGON_RPC_URL: String(runtimeEnv.POLYGON_RPC_URL || procEnv.POLYGON_RPC_URL || '').trim(),
    BASE_RPC_URL: String(runtimeEnv.BASE_RPC_URL || procEnv.BASE_RPC_URL || '').trim(),
    ARBITRUM_RPC_URL: String(runtimeEnv.ARBITRUM_RPC_URL || procEnv.ARBITRUM_RPC_URL || '').trim(),
    OPTIMISM_RPC_URL: String(runtimeEnv.OPTIMISM_RPC_URL || procEnv.OPTIMISM_RPC_URL || '').trim(),
    AVALANCHE_RPC_URL: String(runtimeEnv.AVALANCHE_RPC_URL || procEnv.AVALANCHE_RPC_URL || '').trim(),
    SOLANA_RPC_URL: String(runtimeEnv.SOLANA_RPC_URL || procEnv.SOLANA_RPC_URL || '').trim(),
    PUBLIC_THIRDWEB_CLIENT_ID: String(
      runtimeEnv.PUBLIC_THIRDWEB_CLIENT_ID ||
        procEnv.PUBLIC_THIRDWEB_CLIENT_ID ||
        import.meta.env?.PUBLIC_THIRDWEB_CLIENT_ID ||
        ''
    ).trim(),
    // STRICTLY SERVER-SIDE SECRET — never read from import.meta.env / PUBLIC_* / VITE_*
    THIRDWEB_SECRET_KEY: String(
      runtimeEnv.THIRDWEB_SECRET_KEY || procEnv.THIRDWEB_SECRET_KEY || ''
    ).trim(),
    DEVELOPER_TREASURY_ADDRESS: (() => {
      const raw = String(
        runtimeEnv.DEVELOPER_TREASURY_ADDRESS || procEnv.DEVELOPER_TREASURY_ADDRESS || ''
      ).trim();
      const lower = raw.toLowerCase();
      if (
        !raw ||
        /\s/.test(raw) ||
        /^(0x)?[a-fA-F0-9]{64}$/.test(raw) ||
        lower === '0x0000000000000000000000000000000000000000' ||
        lower === '0x000000000000000000000000000000000000dead'
      ) {
        return '';
      }
      return isValidEvmAddress(raw) ? raw : '';
    })(),
    THIRDWEB_PROJECT_WALLET_ADDRESS: (() => {
      const raw = String(
        runtimeEnv.THIRDWEB_PROJECT_WALLET_ADDRESS || procEnv.THIRDWEB_PROJECT_WALLET_ADDRESS || ''
      ).trim();
      const lower = raw.toLowerCase();
      if (
        !raw ||
        /\s/.test(raw) ||
        /^(0x)?[a-fA-F0-9]{64}$/.test(raw) ||
        lower === '0x0000000000000000000000000000000000000000' ||
        lower === '0x000000000000000000000000000000000000dead'
      ) {
        return '';
      }
      return isValidEvmAddress(raw) ? raw : '';
    })(),
  };
}

export const VERIFIED_BSC_SEED_TOKENS = [
  {
    id: 'tok_bnb_native',
    contract_address: WBNB_ADDRESS,
    name: 'Wrapped BNB',
    symbol: 'WBNB',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/12591/small/binance-coin-logo.png',
    description: 'Canonical BEP-20 Wrapped BNB on BNB Smart Chain Mainnet (1:1 backed by native BNB).',
    category: 'Layer 1',
    price_usd: 615.0,
    price_bnb: 1.0,
    market_cap_usd: 88_500_000_000,
    change_24h: 1.42,
    volume_24h_usd: 1_850_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_usdt_bsc',
    contract_address: USDT_BSC_ADDRESS,
    name: 'Tether USD (BEP-20)',
    symbol: 'USDT',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
    description: 'Binance-Peg BSC-USD (Tether USD) stablecoin on BNB Smart Chain Mainnet.',
    category: 'Stablecoin',
    price_usd: 1.0,
    price_bnb: 0.001626,
    market_cap_usd: 140_000_000_000,
    change_24h: 0.01,
    volume_24h_usd: 45_000_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_usdc_bsc',
    contract_address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
    name: 'USD Coin (BEP-20)',
    symbol: 'USDC',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    description: 'Binance-Peg USD Coin stablecoin backed 1:1 on BNB Smart Chain Mainnet.',
    category: 'Stablecoin',
    price_usd: 1.0,
    price_bnb: 0.001626,
    market_cap_usd: 56_000_000_000,
    change_24h: 0.0,
    volume_24h_usd: 7_200_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_cake_bsc',
    contract_address: '0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82',
    name: 'PancakeSwap Token',
    symbol: 'CAKE',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/12632/small/pancakeswap-cake-logo_.png',
    description: 'Native governance & utility token of PancakeSwap DEX on BNB Smart Chain Mainnet.',
    category: 'DeFi / DEX',
    price_usd: 2.35,
    price_bnb: 0.003821,
    market_cap_usd: 680_000_000,
    change_24h: 3.18,
    volume_24h_usd: 82_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_btcb_bsc',
    contract_address: '0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c',
    name: 'Bitcoin BEP20 (BTCB)',
    symbol: 'BTCB',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/14108/small/Binance-bitcoin.png',
    description: 'Binance-Peg Bitcoin BEP-20 collateralized asset on BNB Smart Chain Mainnet.',
    category: 'Wrapped Assets',
    price_usd: 94500.0,
    price_bnb: 153.6585,
    market_cap_usd: 1_850_000_000_000,
    change_24h: 1.85,
    volume_24h_usd: 32_000_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_eth_bsc',
    contract_address: '0x2170Ed0880ac9A755fd29B2688956BD959F933F8',
    name: 'Ethereum Token (BEP-20)',
    symbol: 'ETH',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
    description: 'Binance-Peg Ethereum BEP-20 asset traded on BNB Smart Chain liquidity pools.',
    category: 'Wrapped Assets',
    price_usd: 3250.0,
    price_bnb: 5.2845,
    market_cap_usd: 390_000_000_000,
    change_24h: 2.14,
    volume_24h_usd: 19_500_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_link_bsc',
    contract_address: '0xF8A0BF9cF54Bb92F17374d9e9A321E6a111a51bD',
    name: 'Chainlink Token (BEP-20)',
    symbol: 'LINK',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/877/small/chainlink-new-logo.png',
    description: 'Decentralized oracle network asset bridged to BNB Smart Chain Mainnet.',
    category: 'Infrastructure',
    price_usd: 18.4,
    price_bnb: 0.029919,
    market_cap_usd: 11_600_000_000,
    change_24h: 2.65,
    volume_24h_usd: 540_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_xrp_bsc',
    contract_address: '0x1D2F0da169ceB9fC7B3144628dB156f3F6c60dBE',
    name: 'XRP Token (BEP-20)',
    symbol: 'XRP',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/44/small/xrp-symbol-white-128.png',
    description: 'Binance-Peg XRP BEP-20 settlement token on BNB Smart Chain Mainnet.',
    category: 'Payments',
    price_usd: 2.42,
    price_bnb: 0.003935,
    market_cap_usd: 138_000_000_000,
    change_24h: -0.74,
    volume_24h_usd: 4_100_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_doge_bsc',
    contract_address: '0xbA2aE424d960c26247Dd6c32edC70B295c744C43',
    name: 'Dogecoin (BEP-20)',
    symbol: 'DOGE',
    decimals: 8,
    logo_url: 'https://assets.coingecko.com/coins/images/5/small/dogecoin.png',
    description: 'Binance-Peg Dogecoin BEP-20 on BNB Smart Chain Mainnet.',
    category: 'Community',
    price_usd: 0.28,
    price_bnb: 0.000455,
    market_cap_usd: 41_000_000_000,
    change_24h: 4.12,
    volume_24h_usd: 2_300_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_fdusd_bsc',
    contract_address: '0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409',
    name: 'First Digital USD (BEP-20)',
    symbol: 'FDUSD',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/31079/small/firstdigitalusd.jpeg',
    description: 'USD-pegged reserve-backed stablecoin actively settled across BNB Smart Chain pools.',
    category: 'Stablecoin',
    price_usd: 1.0,
    price_bnb: 0.001626,
    market_cap_usd: 1_850_000_000,
    change_24h: 0.02,
    volume_24h_usd: 3_400_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_twt_bsc',
    contract_address: '0x4B0F1812e5Df2A09796481Ff14017e6005508003',
    name: 'Trust Wallet Token',
    symbol: 'TWT',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/11085/small/Trust.png',
    description: 'Official utility & governance BEP-20 token of Trust Wallet on BNB Smart Chain.',
    category: 'Infrastructure',
    price_usd: 1.08,
    price_bnb: 0.001756,
    market_cap_usd: 450_000_000,
    change_24h: 1.94,
    volume_24h_usd: 34_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_ada_bsc',
    contract_address: '0x3EE2200Efb3400fAbB9AacF31297cBdD1d435D47',
    name: 'Cardano Token (BEP-20)',
    symbol: 'ADA',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/975/small/cardano.png',
    description: 'Binance-Peg Cardano BEP-20 asset bridged for PancakeSwap V2 liquidity.',
    category: 'Layer 1',
    price_usd: 0.78,
    price_bnb: 0.001268,
    market_cap_usd: 27_800_000_000,
    change_24h: 1.15,
    volume_24h_usd: 940_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_dot_bsc',
    contract_address: '0x7083609fCE4d1d8Dc0C979AAb8c869Ea2C873402',
    name: 'Polkadot Token (BEP-20)',
    symbol: 'DOT',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/12171/small/polkadot.png',
    description: 'Binance-Peg Polkadot BEP-20 cross-chain token on BNB Smart Chain Mainnet.',
    category: 'Infrastructure',
    price_usd: 5.4,
    price_bnb: 0.00878,
    market_cap_usd: 8_200_000_000,
    change_24h: 0.85,
    volume_24h_usd: 285_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_uni_bsc',
    contract_address: '0xBf5140A22578168FD562DCcF235E5D43A02ce9B1',
    name: 'Uniswap (BEP-20)',
    symbol: 'UNI',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/12504/small/uni.jpg',
    description: 'Binance-Peg Uniswap protocol governance asset on BNB Smart Chain.',
    category: 'DeFi / DEX',
    price_usd: 9.25,
    price_bnb: 0.015041,
    market_cap_usd: 5_550_000_000,
    change_24h: 2.04,
    volume_24h_usd: 310_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_avax_bsc',
    contract_address: '0x1CE0c2827e2eF14D5C4f29a091d735A204794041',
    name: 'Avalanche (BEP-20)',
    symbol: 'AVAX',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/12559/small/Avalanche_Circle_RedWhite_Trans.png',
    description: 'Binance-Peg Avalanche BEP-20 smart contract asset on BNB Smart Chain.',
    category: 'Layer 1',
    price_usd: 26.5,
    price_bnb: 0.043089,
    market_cap_usd: 10_900_000_000,
    change_24h: 1.62,
    volume_24h_usd: 420_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_ltc_bsc',
    contract_address: '0x4338665CBB7B2485A8855A139b75D5e34AB0DB94',
    name: 'Litecoin Token (BEP-20)',
    symbol: 'LTC',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/2/small/litecoin.png',
    description: 'Binance-Peg Litecoin BEP-20 payment asset on BNB Smart Chain Mainnet.',
    category: 'Payments',
    price_usd: 112.0,
    price_bnb: 0.182114,
    market_cap_usd: 8_450_000_000,
    change_24h: 0.92,
    volume_24h_usd: 690_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_trx_bsc',
    contract_address: '0xCE7de646e7208a4Ef112cb6ed5038FA6cC6b12e3',
    name: 'TRON (BEP-20)',
    symbol: 'TRX',
    decimals: 6,
    logo_url: 'https://assets.coingecko.com/coins/images/1094/small/tron-logo.png',
    description: 'Binance-Peg TRON BEP-20 settlement token on BNB Smart Chain Mainnet.',
    category: 'Payments',
    price_usd: 0.24,
    price_bnb: 0.00039,
    market_cap_usd: 20_600_000_000,
    change_24h: 0.45,
    volume_24h_usd: 620_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
  {
    id: 'tok_bch_bsc',
    contract_address: '0x8fF795a6F4D97E7887C79beA79aba5cc76444aDf',
    name: 'Bitcoin Cash Token (BEP-20)',
    symbol: 'BCH',
    decimals: 18,
    logo_url: 'https://assets.coingecko.com/coins/images/780/small/bitcoin-cash-circle.png',
    description: 'Binance-Peg Bitcoin Cash BEP-20 asset on BNB Smart Chain Mainnet.',
    category: 'Payments',
    price_usd: 345.0,
    price_bnb: 0.560976,
    market_cap_usd: 6_840_000_000,
    change_24h: -0.35,
    volume_24h_usd: 295_000_000,
    is_verified: 1,
    tradable: 1,
    sellable: 1,
    source: 'bsc_verified',
  },
];

let schemaMigrated = false;
let schemaInitPromise: Promise<void> | null = null;
let platformConfigCache: { fetchedAt: number; map: Record<string, string> } | null = null;

export function clearPlatformConfigCache(): void {
  platformConfigCache = null;
}

export async function ensureDatabaseSchema(db: any): Promise<void> {
  if (!db || schemaMigrated) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    try {
      const existingRes = await db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
        .all()
        .catch(() => null);
      const existingTables = new Set<string>(
        (existingRes?.results || []).map((r: any) => String(r.name))
      );

      const fastPathTables = [
        'users',
        'user_profiles',
        'wallets',
        'wallet_transactions',
        'deposits',
        'withdrawals',
        'transactions',
        'marketplace_tokens',
        'trading_pairs',
        'trade_orders',
        'trade_history',
        'screenshot_submissions',
        'notifications',
        'referrals',
        'admin_users',
        'tokens',
        'crypto_tokens',
        'crypto_transactions',
        'task_evidence',
        'cloudinary_images',
        'wallet_connections',
        'wallet_balances',
        'commission_transactions',
        'token_metadata',
        'user_locations',
        'location_permissions',
        'user_location_history',
        'tasks',
        'task_submissions',
        'enquiries',
        'coin_creations',
        'app_settings',
        'supported_networks',
      ];

      if (fastPathTables.every((t) => existingTables.has(t))) {
        const [pairOk, tokOk, proofCheck] = await Promise.all([
          db.prepare('SELECT 1 AS ok FROM trading_pairs LIMIT 1').first().catch(() => null),
          db.prepare('SELECT COUNT(*) AS c FROM tokens').first().catch(() => null),
          db.prepare('SELECT activation_proof_url FROM users LIMIT 1').first().catch(() => undefined),
        ]);
        if (pairOk && Number(tokOk?.c || 0) >= 18 && proofCheck !== undefined) {
          schemaMigrated = true;
          return;
        }
      }
    } catch (err) {
      console.error('[D1 Schema Check Error]', err);
    }

  const createTableStatements = [
    // Preserve core legacy tables and ensure crypto-ready tables exist
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      firebase_uid TEXT,
      name TEXT,
      full_name TEXT,
      email TEXT UNIQUE,
      phone TEXT,
      role TEXT DEFAULT 'trader',
      requested_role TEXT DEFAULT 'trader',
      payment_status TEXT DEFAULT 'active',
      status TEXT DEFAULT 'active',
      account_status TEXT DEFAULT 'active',
      avatar_url TEXT,
      wallet_address TEXT,
      balance REAL DEFAULT 0,
      bnb_balance REAL DEFAULT 0,
      total_deposited REAL DEFAULT 0,
      total_withdrawn REAL DEFAULT 0,
      total_earned REAL DEFAULT 0,
      total_fees_paid REAL DEFAULT 0,
      pending_balance REAL DEFAULT 0,
      locked_budget_balance REAL DEFAULT 0,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      referral_code TEXT,
      referred_by TEXT,
      email_verified INTEGER DEFAULT 0,
      is_activated INTEGER DEFAULT 0,
      activated_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS user_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      full_name TEXT,
      business_name TEXT,
      email TEXT,
      phone TEXT,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      referral_code TEXT,
      referred_by TEXT,
      email_verified INTEGER DEFAULT 0,
      is_activated INTEGER DEFAULT 0,
      activation_paid_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS user_roles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      role TEXT NOT NULL DEFAULT 'earner',
      assigned_by TEXT DEFAULT 'self_signup',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS earner_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      email TEXT,
      full_name TEXT,
      phone TEXT,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      referral_code TEXT,
      referred_by TEXT,
      is_activated INTEGER DEFAULT 0,
      activated_at TEXT,
      total_earned_bnb REAL DEFAULT 0,
      tasks_completed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS employer_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      email TEXT,
      contact_name TEXT,
      business_name TEXT,
      phone TEXT,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      is_activated INTEGER DEFAULT 0,
      activated_at TEXT,
      total_funded_bnb REAL DEFAULT 0,
      total_escrowed_bnb REAL DEFAULT 0,
      campaigns_created INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS earners (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      email TEXT,
      full_name TEXT,
      phone TEXT,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      referral_code TEXT,
      referred_by TEXT,
      is_activated INTEGER DEFAULT 0,
      activated_at TEXT,
      total_earned_bnb REAL DEFAULT 0,
      tasks_completed INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS employers (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      email TEXT,
      contact_name TEXT,
      business_name TEXT,
      phone TEXT,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      is_activated INTEGER DEFAULT 0,
      activated_at TEXT,
      total_funded_bnb REAL DEFAULT 0,
      total_escrowed_bnb REAL DEFAULT 0,
      campaigns_created INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS user_wallets (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      available_balance REAL DEFAULT 0,
      pending_balance REAL DEFAULT 0,
      locked_budget_balance REAL DEFAULT 0,
      total_balance REAL DEFAULT 0,
      total_earnings REAL DEFAULT 0,
      total_deposits REAL DEFAULT 0,
      total_withdrawals REAL DEFAULT 0,
      wallet_address TEXT,
      currency TEXT DEFAULT 'BNB',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      balance REAL DEFAULT 0,
      bnb_balance REAL DEFAULT 0,
      wallet_address TEXT,
      currency TEXT DEFAULT 'BNB',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS deposits (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      transaction_id TEXT,
      tx_hash TEXT UNIQUE,
      from_address TEXT,
      to_address TEXT,
      email TEXT,
      user_email TEXT,
      user_name TEXT,
      amount REAL NOT NULL,
      gross_amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      fee REAL DEFAULT 0,
      net_amount REAL DEFAULT 0,
      transaction_type TEXT DEFAULT 'bnb_deposit',
      currency TEXT DEFAULT 'BNB',
      chain_id INTEGER DEFAULT 56,
      block_number INTEGER DEFAULT 0,
      confirmations INTEGER DEFAULT 0,
      reference TEXT UNIQUE,
      payment_method TEXT DEFAULT 'bnb_onchain',
      status TEXT DEFAULT 'pending',
      payment_status TEXT DEFAULT 'pending',
      failure_reason TEXT,
      verified_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT,
      reviewed_at TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      user_name TEXT,
      amount REAL NOT NULL,
      gross_amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      fee REAL DEFAULT 0,
      net_amount REAL DEFAULT 0,
      currency TEXT DEFAULT 'BNB',
      destination_address TEXT,
      network TEXT DEFAULT 'BNB Smart Chain Mainnet',
      tx_hash TEXT UNIQUE,
      transaction_type TEXT DEFAULT 'bnb_withdrawal',
      reference TEXT UNIQUE,
      bank_name TEXT DEFAULT 'BNB Smart Chain Mainnet',
      account_number TEXT DEFAULT '',
      account_name TEXT DEFAULT '',
      status TEXT DEFAULT 'Pending',
      funds_reserved INTEGER DEFAULT 0,
      restored_at TEXT,
      admin_id TEXT,
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT,
      reviewed_at TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT,
      user_id TEXT NOT NULL,
      email TEXT,
      product_id TEXT,
      amount REAL NOT NULL,
      gross_amount REAL DEFAULT 0,
      fee_amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      fee REAL DEFAULT 0,
      net_amount REAL NOT NULL,
      currency TEXT DEFAULT 'BNB',
      chain_id INTEGER DEFAULT 56,
      payment_gateway TEXT DEFAULT 'bnb_chain',
      payment_method TEXT DEFAULT 'bnb_onchain',
      description TEXT,
      status TEXT DEFAULT 'pending',
      transaction_type TEXT NOT NULL,
      gateway_response TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT,
      verified_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT,
      amount REAL NOT NULL,
      gross_amount REAL DEFAULT 0,
      fee_amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      net_amount REAL NOT NULL,
      type TEXT NOT NULL,
      transaction_type TEXT,
      description TEXT,
      status TEXT DEFAULT 'Pending',
      admin_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      completed_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY,
      contract_address TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      logo_url TEXT,
      description TEXT,
      category TEXT DEFAULT 'BEP-20',
      price_usd REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      market_cap_usd REAL DEFAULT 0,
      change_24h REAL DEFAULT 0,
      volume_24h_usd REAL DEFAULT 0,
      is_verified INTEGER DEFAULT 0,
      tradable INTEGER DEFAULT 1,
      sellable INTEGER DEFAULT 1,
      source TEXT DEFAULT 'bsc_verified',
      created_by_user_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS token_holdings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_id TEXT NOT NULL,
      contract_address TEXT NOT NULL,
      symbol TEXT NOT NULL,
      balance REAL DEFAULT 0,
      avg_buy_price_bnb REAL DEFAULT 0,
      total_cost_bnb REAL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, contract_address),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS coin_creations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      description TEXT,
      logo_url TEXT,
      total_supply TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      token_type TEXT DEFAULT 'standard',
      contract_address TEXT UNIQUE,
      deploy_tx_hash TEXT UNIQUE,
      fee_tx_hash TEXT UNIQUE,
      fee_bnb REAL DEFAULT 0,
      gas_estimate_bnb REAL DEFAULT 0,
      deployer_address TEXT,
      approval_status TEXT DEFAULT 'pending',
      deploy_status TEXT DEFAULT 'awaiting_payment',
      source_verified INTEGER DEFAULT 1,
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      deployed_at TEXT,
      approved_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS crypto_tokens (
      id TEXT PRIMARY KEY,
      contract_address TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      logo_url TEXT,
      description TEXT,
      category TEXT DEFAULT 'BEP-20',
      price_usd REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      market_cap_usd REAL DEFAULT 0,
      change_24h REAL DEFAULT 0,
      volume_24h_usd REAL DEFAULT 0,
      is_verified INTEGER DEFAULT 0,
      tradable INTEGER DEFAULT 1,
      sellable INTEGER DEFAULT 1,
      source TEXT DEFAULT 'bsc_verified',
      created_by_user_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS marketplace_orders (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT UNIQUE,
      user_id TEXT NOT NULL,
      email TEXT,
      order_side TEXT DEFAULT 'buy',
      token_id TEXT,
      contract_address TEXT,
      token_symbol TEXT,
      token_amount REAL DEFAULT 0,
      bnb_amount REAL DEFAULT 0,
      fee_bnb REAL DEFAULT 0,
      net_bnb REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      gas_fee_bnb REAL DEFAULT 0,
      execution_mode TEXT DEFAULT 'pancakeswap_v2',
      product_id TEXT,
      product_title TEXT,
      category TEXT,
      amount REAL DEFAULT 0,
      platform_fee REAL DEFAULT 0,
      vendor_amount REAL DEFAULT 0,
      vendor_id TEXT,
      status TEXT DEFAULT 'pending',
      delivery_unlocked INTEGER DEFAULT 0,
      download_url TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      verified_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS crypto_transactions (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT UNIQUE,
      user_id TEXT NOT NULL,
      email TEXT,
      side TEXT DEFAULT 'buy',
      token_id TEXT,
      contract_address TEXT,
      token_symbol TEXT,
      token_amount REAL DEFAULT 0,
      bnb_amount REAL DEFAULT 0,
      fee_bnb REAL DEFAULT 0,
      net_bnb REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      slippage_pct REAL DEFAULT 2,
      price_impact_pct REAL DEFAULT 0,
      gas_fee_bnb REAL DEFAULT 0,
      execution_mode TEXT DEFAULT 'pancakeswap_v2',
      status TEXT DEFAULT 'pending',
      failure_reason TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      verified_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS supported_networks (
      id TEXT PRIMARY KEY,
      chain_id INTEGER UNIQUE NOT NULL,
      name TEXT NOT NULL,
      native_currency TEXT NOT NULL,
      symbol TEXT NOT NULL,
      rpc_url TEXT NOT NULL,
      explorer_url TEXT NOT NULL,
      required_confirmations INTEGER DEFAULT 2,
      is_active INTEGER DEFAULT 1,
      is_default INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS watchlists (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_id TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, token_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS security_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      user_email TEXT,
      event_type TEXT NOT NULL,
      severity TEXT DEFAULT 'info',
      ip_address TEXT,
      tx_hash TEXT,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      role TEXT DEFAULT 'superadmin',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      notification_type TEXT DEFAULT 'info',
      is_read INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS cloudinary_images (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      user_name TEXT,
      category TEXT NOT NULL,
      folder TEXT NOT NULL,
      public_id TEXT UNIQUE NOT NULL,
      secure_url TEXT NOT NULL,
      format TEXT,
      bytes INTEGER DEFAULT 0,
      width INTEGER DEFAULT 0,
      height INTEGER DEFAULT 0,
      status TEXT DEFAULT 'approved',
      related_id TEXT,
      review_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      creator_id TEXT NOT NULL,
      creator_email TEXT,
      creator_name TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Social & Engagement',
      instructions TEXT NOT NULL,
      evidence_requirements TEXT NOT NULL,
      task_image_url TEXT,
      workers_required INTEGER NOT NULL DEFAULT 1,
      completed_workers INTEGER NOT NULL DEFAULT 0,
      reward_ngn REAL NOT NULL DEFAULT 0,
      reward_bnb REAL NOT NULL DEFAULT 0,
      total_budget_ngn REAL NOT NULL DEFAULT 0,
      total_budget_bnb REAL NOT NULL DEFAULT 0,
      currency TEXT DEFAULT 'NGN',
      local_reward_amount REAL DEFAULT 0,
      local_budget_amount REAL DEFAULT 0,
      deadline TEXT,
      funding_method TEXT DEFAULT 'wallet_balance',
      funding_tx_hash TEXT,
      funding_reference TEXT UNIQUE,
      escrow_budget_bnb REAL DEFAULT 0,
      commission_bnb REAL DEFAULT 0,
      net_worker_reward_bnb REAL DEFAULT 0,
      net_worker_reward_ngn REAL DEFAULT 0,
      status TEXT DEFAULT 'active',
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS task_escrow (
      id TEXT PRIMARY KEY,
      task_id TEXT UNIQUE NOT NULL,
      employer_id TEXT NOT NULL,
      gross_funded_bnb REAL NOT NULL DEFAULT 0,
      commission_bnb REAL NOT NULL DEFAULT 0,
      escrow_total_bnb REAL NOT NULL DEFAULT 0,
      remaining_escrow_bnb REAL NOT NULL DEFAULT 0,
      released_escrow_bnb REAL NOT NULL DEFAULT 0,
      refunded_escrow_bnb REAL NOT NULL DEFAULT 0,
      gross_funded_ngn REAL NOT NULL DEFAULT 0,
      escrow_total_ngn REAL NOT NULL DEFAULT 0,
      remaining_escrow_ngn REAL NOT NULL DEFAULT 0,
      funding_reference TEXT UNIQUE,
      funding_tx_hash TEXT,
      status TEXT DEFAULT 'funded',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (employer_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS task_budgets (
      id TEXT PRIMARY KEY,
      task_id TEXT UNIQUE NOT NULL,
      creator_id TEXT NOT NULL,
      total_budget_bnb REAL NOT NULL DEFAULT 0,
      remaining_budget_bnb REAL NOT NULL DEFAULT 0,
      spent_budget_bnb REAL NOT NULL DEFAULT 0,
      refunded_budget_bnb REAL NOT NULL DEFAULT 0,
      total_budget_ngn REAL NOT NULL DEFAULT 0,
      remaining_budget_ngn REAL NOT NULL DEFAULT 0,
      status TEXT DEFAULT 'funded',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS task_submissions (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      worker_email TEXT,
      worker_name TEXT,
      proof_text TEXT,
      proof_url TEXT,
      evidence_image_url TEXT,
      reward_ngn REAL DEFAULT 0,
      reward_bnb REAL DEFAULT 0,
      commission_bnb REAL DEFAULT 0,
      net_worker_bnb REAL DEFAULT 0,
      status TEXT DEFAULT 'started',
      review_note TEXT,
      reviewer_id TEXT,
      started_at TEXT DEFAULT CURRENT_TIMESTAMP,
      submitted_at TEXT,
      reviewed_at TEXT,
      UNIQUE(task_id, worker_id),
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (worker_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS task_payments (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      submission_id TEXT UNIQUE NOT NULL,
      creator_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      worker_email TEXT,
      reference TEXT UNIQUE NOT NULL,
      gross_bnb REAL NOT NULL,
      commission_percent REAL DEFAULT 30,
      commission_bnb REAL NOT NULL,
      net_worker_bnb REAL NOT NULL,
      gross_ngn REAL DEFAULT 0,
      commission_ngn REAL DEFAULT 0,
      net_worker_ngn REAL DEFAULT 0,
      status TEXT DEFAULT 'completed',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS account_activations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      country TEXT DEFAULT 'NG',
      local_currency TEXT DEFAULT 'NGN',
      ngn_reference_amount REAL DEFAULT 5000,
      local_amount REAL DEFAULT 5000,
      exchange_rate REAL DEFAULT 1,
      bnb_amount REAL NOT NULL,
      gross_bnb REAL NOT NULL,
      commission_percent REAL DEFAULT 30,
      commission_bnb REAL NOT NULL,
      net_bnb REAL NOT NULL,
      payment_method TEXT DEFAULT 'bnb_onchain',
      tx_hash TEXT UNIQUE,
      reference TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'completed',
      verified_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS developer_commissions (
      id TEXT PRIMARY KEY,
      developer_email TEXT DEFAULT 'bunnysusanfabio@gmail.com',
      source_type TEXT NOT NULL,
      source_id TEXT NOT NULL,
      source_reference TEXT UNIQUE NOT NULL,
      payer_user_id TEXT,
      payer_email TEXT,
      currency TEXT DEFAULT 'BNB',
      gross_amount REAL NOT NULL,
      commission_percent REAL DEFAULT 30,
      commission_amount REAL NOT NULL,
      net_amount REAL NOT NULL,
      gross_ngn REAL DEFAULT 0,
      commission_ngn REAL DEFAULT 0,
      net_ngn REAL DEFAULT 0,
      tx_hash TEXT,
      status TEXT DEFAULT 'credited',
      description TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS exchange_rates (
      id TEXT PRIMARY KEY,
      base_currency TEXT NOT NULL DEFAULT 'NGN',
      target_currency TEXT NOT NULL,
      rate REAL NOT NULL,
      bnb_usd REAL DEFAULT 0,
      bnb_ngn REAL DEFAULT 0,
      source TEXT,
      fetched_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(base_currency, target_currency)
    )`,
    `CREATE TABLE IF NOT EXISTS payment_receipts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      transaction_type TEXT NOT NULL,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT,
      payment_method TEXT,
      currency TEXT DEFAULT 'BNB',
      gross_amount REAL NOT NULL,
      commission_amount REAL NOT NULL,
      net_amount REAL NOT NULL,
      local_currency TEXT DEFAULT 'NGN',
      local_amount REAL DEFAULT 0,
      ngn_amount REAL DEFAULT 0,
      status TEXT DEFAULT 'completed',
      description TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_email TEXT,
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT,
      ip_address TEXT,
      tx_hash TEXT,
      details TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS task_evidence (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      submission_id TEXT,
      user_id TEXT NOT NULL,
      cloudinary_public_id TEXT NOT NULL,
      asset_url TEXT NOT NULL,
      format TEXT,
      bytes INTEGER DEFAULT 0,
      width INTEGER DEFAULT 0,
      height INTEGER DEFAULT 0,
      source_mode TEXT DEFAULT 'cloudinary_signed',
      status TEXT DEFAULT 'attached',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      replaced_at TEXT,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
      FOREIGN KEY (submission_id) REFERENCES task_submissions(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      attachment_url TEXT,
      attachment_public_id TEXT,
      status TEXT NOT NULL DEFAULT 'Submitted',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS enquiry_responses (
      id TEXT PRIMARY KEY,
      enquiry_id TEXT NOT NULL,
      responder_user_id TEXT NOT NULL,
      responder_email TEXT,
      responder_role TEXT DEFAULT 'admin',
      message TEXT NOT NULL,
      status_after TEXT NOT NULL DEFAULT 'Responded',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (enquiry_id) REFERENCES enquiries(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS video_sellers (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      stage_name TEXT NOT NULL,
      legal_name TEXT NOT NULL,
      email TEXT NOT NULL,
      country TEXT DEFAULT 'NG',
      currency TEXT DEFAULT 'NGN',
      date_of_birth TEXT NOT NULL,
      id_document_url TEXT NOT NULL,
      selfie_verification_url TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      reviewer_id TEXT,
      review_note TEXT,
      verified_at TEXT,
      total_earned_bnb REAL DEFAULT 0,
      total_sales INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS performer_verifications (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      performer_name TEXT NOT NULL,
      date_of_birth TEXT NOT NULL,
      id_type TEXT NOT NULL DEFAULT 'government_id',
      id_document_url TEXT NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      reviewed_by TEXT,
      review_note TEXT,
      verified_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (seller_id) REFERENCES video_sellers(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      performer_verification_id TEXT,
      listing_id TEXT,
      performer_name TEXT NOT NULL,
      consent_document_url TEXT NOT NULL,
      ownership_proof_url TEXT NOT NULL,
      signed_at TEXT NOT NULL,
      rights_attested INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      verified_by TEXT,
      review_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (seller_id) REFERENCES video_sellers(id) ON DELETE CASCADE,
      FOREIGN KEY (performer_verification_id) REFERENCES performer_verifications(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS video_listings (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'I LOVE SEXXX',
      subcategory TEXT NOT NULL DEFAULT 'Featured',
      thumbnail_url TEXT,
      preview_clip_key TEXT,
      protected_video_key TEXT NOT NULL,
      hosting_provider TEXT NOT NULL DEFAULT 'private_r2_stream',
      duration_seconds INTEGER DEFAULT 0,
      price_ngn REAL NOT NULL DEFAULT 10000,
      moderation_status TEXT NOT NULL DEFAULT 'pending_review',
      moderation_note TEXT,
      is_18_plus_confirmed INTEGER NOT NULL DEFAULT 1,
      consent_verified INTEGER NOT NULL DEFAULT 0,
      ownership_verified INTEGER NOT NULL DEFAULT 0,
      purchase_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      published_at TEXT,
      FOREIGN KEY (seller_id) REFERENCES video_sellers(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS video_purchases (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      buyer_user_id TEXT NOT NULL,
      buyer_email TEXT,
      seller_id TEXT NOT NULL,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT UNIQUE,
      payment_method TEXT NOT NULL,
      buyer_currency TEXT DEFAULT 'NGN',
      local_price REAL DEFAULT 0,
      exchange_rate REAL DEFAULT 1,
      ngn_amount REAL NOT NULL DEFAULT 10000,
      gross_bnb REAL NOT NULL,
      commission_percent REAL DEFAULT 30,
      commission_bnb REAL NOT NULL,
      seller_net_bnb REAL NOT NULL,
      network_fee_bnb REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'completed',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(listing_id, buyer_user_id),
      FOREIGN KEY (listing_id) REFERENCES video_listings(id) ON DELETE CASCADE,
      FOREIGN KEY (buyer_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (seller_id) REFERENCES video_sellers(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS video_access (
      id TEXT PRIMARY KEY,
      purchase_id TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      access_token_hash TEXT,
      expires_at TEXT,
      revocation_status TEXT NOT NULL DEFAULT 'active',
      view_count INTEGER DEFAULT 0,
      last_accessed_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(listing_id, user_id),
      FOREIGN KEY (purchase_id) REFERENCES video_purchases(id) ON DELETE CASCADE,
      FOREIGN KEY (listing_id) REFERENCES video_listings(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS seller_payments (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      seller_user_id TEXT NOT NULL,
      listing_id TEXT NOT NULL,
      purchase_id TEXT UNIQUE NOT NULL,
      reference TEXT UNIQUE NOT NULL,
      gross_bnb REAL NOT NULL,
      commission_percent REAL DEFAULT 30,
      commission_bnb REAL NOT NULL,
      net_seller_bnb REAL NOT NULL,
      gross_ngn REAL DEFAULT 0,
      net_seller_ngn REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'credited_to_wallet',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (seller_id) REFERENCES video_sellers(id) ON DELETE CASCADE,
      FOREIGN KEY (seller_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (listing_id) REFERENCES video_listings(id) ON DELETE CASCADE,
      FOREIGN KEY (purchase_id) REFERENCES video_purchases(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS content_reports (
      id TEXT PRIMARY KEY,
      listing_id TEXT NOT NULL,
      reporter_user_id TEXT,
      reporter_email TEXT,
      reason TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      resolution_note TEXT,
      reviewed_by TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      resolved_at TEXT,
      FOREIGN KEY (listing_id) REFERENCES video_listings(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS moderation_records (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      reason TEXT,
      moderator_user_id TEXT NOT NULL,
      moderator_email TEXT,
      previous_status TEXT,
      next_status TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS marketplace_tokens (
      id TEXT PRIMARY KEY,
      contract_address TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      logo_url TEXT,
      description TEXT,
      category TEXT DEFAULT 'BEP-20',
      price_usd REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      market_cap_usd REAL DEFAULT 0,
      change_24h REAL DEFAULT 0,
      volume_24h_usd REAL DEFAULT 0,
      is_verified INTEGER DEFAULT 0,
      tradable INTEGER DEFAULT 1,
      sellable INTEGER DEFAULT 1,
      source TEXT DEFAULT 'bsc_verified',
      created_by_user_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS trading_pairs (
      id TEXT PRIMARY KEY,
      pair_symbol TEXT UNIQUE NOT NULL,
      base_symbol TEXT NOT NULL,
      quote_symbol TEXT NOT NULL,
      base_token_id TEXT,
      quote_token_id TEXT,
      base_contract TEXT NOT NULL,
      quote_contract TEXT NOT NULL,
      dex_name TEXT DEFAULT 'PancakeSwap V2',
      router_address TEXT DEFAULT '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      factory_address TEXT DEFAULT '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73',
      pair_address TEXT,
      liquidity_bnb REAL DEFAULT 0,
      liquidity_usd REAL DEFAULT 0,
      last_price_bnb REAL DEFAULT 0,
      last_price_usd REAL DEFAULT 0,
      fee_bps INTEGER DEFAULT 25,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS trade_orders (
      id TEXT PRIMARY KEY,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT UNIQUE,
      user_id TEXT NOT NULL,
      email TEXT,
      order_side TEXT NOT NULL DEFAULT 'buy',
      pair_symbol TEXT,
      token_id TEXT,
      contract_address TEXT,
      token_sold TEXT NOT NULL,
      token_purchased TEXT NOT NULL,
      token_amount REAL DEFAULT 0,
      bnb_amount REAL DEFAULT 0,
      fee_bnb REAL DEFAULT 0,
      net_bnb REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      slippage_pct REAL DEFAULT 2,
      price_impact_pct REAL DEFAULT 0,
      gas_fee_bnb REAL DEFAULT 0,
      execution_mode TEXT DEFAULT 'pancakeswap_v2',
      status TEXT DEFAULT 'pending',
      failure_reason TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      verified_at TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS trade_history (
      id TEXT PRIMARY KEY,
      order_id TEXT,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT,
      user_id TEXT NOT NULL,
      email TEXT,
      side TEXT NOT NULL DEFAULT 'buy',
      pair_symbol TEXT,
      token_id TEXT,
      contract_address TEXT,
      token_symbol TEXT,
      token_sold TEXT,
      token_purchased TEXT,
      token_amount REAL DEFAULT 0,
      bnb_amount REAL DEFAULT 0,
      fee_bnb REAL DEFAULT 0,
      net_bnb REAL DEFAULT 0,
      price_bnb REAL DEFAULT 0,
      slippage_pct REAL DEFAULT 2,
      price_impact_pct REAL DEFAULT 0,
      gas_fee_bnb REAL DEFAULT 0,
      execution_mode TEXT DEFAULT 'pancakeswap_v2',
      status TEXT DEFAULT 'pending',
      failure_reason TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      settled_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS screenshot_submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      user_name TEXT,
      category TEXT NOT NULL DEFAULT 'task-evidence',
      folder TEXT NOT NULL,
      cloudinary_image_id TEXT,
      task_id TEXT,
      submission_id TEXT,
      public_id TEXT UNIQUE NOT NULL,
      secure_url TEXT NOT NULL,
      app_url TEXT,
      format TEXT,
      bytes INTEGER DEFAULT 0,
      width INTEGER DEFAULT 0,
      height INTEGER DEFAULT 0,
      source_mode TEXT DEFAULT 'cloudinary_signed',
      status TEXT DEFAULT 'pending',
      review_note TEXT,
      reviewed_by TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      reviewed_at TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY,
      referrer_id TEXT NOT NULL,
      referred_user_id TEXT UNIQUE NOT NULL,
      referral_code TEXT NOT NULL,
      reward REAL DEFAULT 0,
      status TEXT DEFAULT 'pending',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (referrer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (referred_user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS user_locations (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      country TEXT DEFAULT '',
      country_code TEXT DEFAULT '',
      state TEXT DEFAULT '',
      city TEXT DEFAULT '',
      formatted_address TEXT,
      latitude REAL,
      longitude REAL,
      accuracy REAL,
      permission_status TEXT NOT NULL DEFAULT 'pending',
      verification_status TEXT NOT NULL DEFAULT 'Verification pending',
      verification_method TEXT NOT NULL DEFAULT 'pending',
      consent_granted INTEGER NOT NULL DEFAULT 0,
      consent_version TEXT DEFAULT '2026-v1',
      place_id TEXT,
      retention_expires_at TEXT,
      revoked_at TEXT,
      last_verified_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS location_permissions (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      country TEXT DEFAULT '',
      state TEXT DEFAULT '',
      city TEXT DEFAULT '',
      latitude REAL,
      longitude REAL,
      accuracy REAL,
      permission_status TEXT NOT NULL DEFAULT 'pending',
      verification_status TEXT NOT NULL DEFAULT 'Verification pending',
      verification_method TEXT NOT NULL DEFAULT 'pending',
      consent_granted INTEGER NOT NULL DEFAULT 0,
      consent_text TEXT,
      granted_at TEXT,
      revoked_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS location_verifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      country TEXT DEFAULT '',
      country_code TEXT DEFAULT '',
      state TEXT DEFAULT '',
      city TEXT DEFAULT '',
      formatted_address TEXT,
      latitude REAL,
      longitude REAL,
      accuracy REAL,
      permission_status TEXT NOT NULL DEFAULT 'pending',
      verification_status TEXT NOT NULL DEFAULT 'Verification pending',
      verification_method TEXT NOT NULL DEFAULT 'pending',
      provider TEXT DEFAULT 'google_geocoding',
      place_id TEXT,
      verified_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS location_update_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      country TEXT DEFAULT '',
      state TEXT DEFAULT '',
      city TEXT DEFAULT '',
      latitude REAL,
      longitude REAL,
      accuracy REAL,
      permission_status TEXT NOT NULL DEFAULT 'pending',
      verification_status TEXT NOT NULL DEFAULT 'Verification pending',
      verification_method TEXT NOT NULL DEFAULT 'pending',
      action TEXT NOT NULL DEFAULT 'location_updated',
      actor_user_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS wallet_connections (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      wallet_address TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT 'metamask',
      chain_id INTEGER NOT NULL DEFAULT 56,
      network_name TEXT DEFAULT 'BNB Smart Chain Mainnet',
      status TEXT NOT NULL DEFAULT 'connected',
      is_dapp_browser INTEGER DEFAULT 0,
      user_agent TEXT,
      connected_at TEXT DEFAULT CURRENT_TIMESTAMP,
      disconnected_at TEXT,
      last_seen_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS wallet_balances (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      wallet_address TEXT NOT NULL,
      chain_id INTEGER NOT NULL DEFAULT 56,
      token_id TEXT,
      contract_address TEXT NOT NULL,
      symbol TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      balance REAL NOT NULL DEFAULT 0,
      usd_value REAL DEFAULT 0,
      bnb_value REAL DEFAULT 0,
      source TEXT DEFAULT 'bsc_rpc',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(wallet_address, contract_address)
    )`,
    `CREATE TABLE IF NOT EXISTS commission_transactions (
      id TEXT PRIMARY KEY,
      commission_id TEXT,
      order_id TEXT,
      reference TEXT UNIQUE NOT NULL,
      tx_hash TEXT,
      user_id TEXT,
      user_email TEXT,
      developer_email TEXT DEFAULT 'bunnysusanfabio@gmail.com',
      developer_wallet TEXT,
      source_type TEXT NOT NULL,
      commission_percent REAL NOT NULL DEFAULT 30,
      fee_basis TEXT NOT NULL DEFAULT '30% platform service commission',
      gross_bnb REAL NOT NULL DEFAULT 0,
      commission_bnb REAL NOT NULL DEFAULT 0,
      net_bnb REAL NOT NULL DEFAULT 0,
      gross_usd REAL DEFAULT 0,
      commission_usd REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'credited',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS token_metadata (
      id TEXT PRIMARY KEY,
      contract_address TEXT UNIQUE NOT NULL,
      token_id TEXT,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL,
      decimals INTEGER DEFAULT 18,
      total_supply TEXT DEFAULT '0',
      has_bytecode INTEGER DEFAULT 0,
      is_verified_source INTEGER DEFAULT 0,
      pair_address TEXT,
      quote_token_symbol TEXT DEFAULT 'WBNB',
      liquidity_bnb REAL DEFAULT 0,
      liquidity_usd REAL DEFAULT 0,
      derived_price_bnb REAL DEFAULT 0,
      derived_price_usd REAL DEFAULT 0,
      has_liquidity INTEGER DEFAULT 0,
      routing_path TEXT,
      risk_flags TEXT,
      metadata_source TEXT DEFAULT 'bsc_rpc',
      last_checked_at TEXT DEFAULT CURRENT_TIMESTAMP,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
  ];

  const alterTableStatements = [
    // Additive columns on existing tables (safe if already present)
    `ALTER TABLE users ADD COLUMN firebase_uid TEXT`,
    `ALTER TABLE users ADD COLUMN full_name TEXT`,
    `ALTER TABLE users ADD COLUMN business_name TEXT`,
    `ALTER TABLE users ADD COLUMN activation_proof_url TEXT`,
    `ALTER TABLE users ADD COLUMN account_status TEXT DEFAULT 'active'`,
    `ALTER TABLE users ADD COLUMN wallet_address TEXT`,
    `ALTER TABLE users ADD COLUMN bnb_balance REAL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN pending_balance REAL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN locked_budget_balance REAL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN country TEXT DEFAULT 'NG'`,
    `ALTER TABLE users ADD COLUMN currency TEXT DEFAULT 'NGN'`,
    `ALTER TABLE users ADD COLUMN referral_code TEXT`,
    `ALTER TABLE users ADD COLUMN referred_by TEXT`,
    `ALTER TABLE users ADD COLUMN email_verified INTEGER DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN activated_at TEXT`,
    `ALTER TABLE user_profiles ADD COLUMN business_name TEXT`,
    `ALTER TABLE account_activations ADD COLUMN account_role TEXT DEFAULT 'earner'`,
    `ALTER TABLE tasks ADD COLUMN escrow_budget_bnb REAL DEFAULT 0`,
    `ALTER TABLE tasks ADD COLUMN commission_bnb REAL DEFAULT 0`,
    `ALTER TABLE tasks ADD COLUMN net_worker_reward_bnb REAL DEFAULT 0`,
    `ALTER TABLE tasks ADD COLUMN net_worker_reward_ngn REAL DEFAULT 0`,
    `ALTER TABLE wallets ADD COLUMN bnb_balance REAL DEFAULT 0`,
    `ALTER TABLE wallets ADD COLUMN wallet_address TEXT`,
    `ALTER TABLE deposits ADD COLUMN tx_hash TEXT`,
    `ALTER TABLE deposits ADD COLUMN from_address TEXT`,
    `ALTER TABLE deposits ADD COLUMN to_address TEXT`,
    `ALTER TABLE deposits ADD COLUMN chain_id INTEGER DEFAULT 56`,
    `ALTER TABLE deposits ADD COLUMN block_number INTEGER DEFAULT 0`,
    `ALTER TABLE deposits ADD COLUMN confirmations INTEGER DEFAULT 0`,
    `ALTER TABLE deposits ADD COLUMN fee REAL DEFAULT 0`,
    `ALTER TABLE deposits ADD COLUMN failure_reason TEXT`,
    `ALTER TABLE deposits ADD COLUMN updated_at TEXT DEFAULT CURRENT_TIMESTAMP`,
    `ALTER TABLE withdrawals ADD COLUMN currency TEXT DEFAULT 'BNB'`,
    `ALTER TABLE withdrawals ADD COLUMN destination_address TEXT`,
    `ALTER TABLE withdrawals ADD COLUMN network TEXT DEFAULT 'BNB Smart Chain Mainnet'`,
    `ALTER TABLE withdrawals ADD COLUMN tx_hash TEXT`,
    `ALTER TABLE withdrawals ADD COLUMN fee REAL DEFAULT 0`,
    `ALTER TABLE transactions ADD COLUMN tx_hash TEXT`,
    `ALTER TABLE transactions ADD COLUMN chain_id INTEGER DEFAULT 56`,
    `ALTER TABLE transactions ADD COLUMN fee REAL DEFAULT 0`,
    `ALTER TABLE transactions ADD COLUMN payment_method TEXT DEFAULT 'bnb_onchain'`,
    `ALTER TABLE transactions ADD COLUMN description TEXT`,
    `ALTER TABLE transactions ADD COLUMN completed_at TEXT`,
    `ALTER TABLE wallet_transactions ADD COLUMN tx_hash TEXT`,
    `ALTER TABLE marketplace_orders ADD COLUMN tx_hash TEXT`,
    `ALTER TABLE marketplace_orders ADD COLUMN order_side TEXT DEFAULT 'buy'`,
    `ALTER TABLE marketplace_orders ADD COLUMN token_id TEXT`,
    `ALTER TABLE marketplace_orders ADD COLUMN contract_address TEXT`,
    `ALTER TABLE marketplace_orders ADD COLUMN token_symbol TEXT`,
    `ALTER TABLE marketplace_orders ADD COLUMN token_amount REAL DEFAULT 0`,
    `ALTER TABLE marketplace_orders ADD COLUMN bnb_amount REAL DEFAULT 0`,
    `ALTER TABLE marketplace_orders ADD COLUMN fee_bnb REAL DEFAULT 0`,
    `ALTER TABLE marketplace_orders ADD COLUMN net_bnb REAL DEFAULT 0`,
    `ALTER TABLE marketplace_orders ADD COLUMN price_bnb REAL DEFAULT 0`,
    `ALTER TABLE marketplace_orders ADD COLUMN gas_fee_bnb REAL DEFAULT 0`,
    `ALTER TABLE marketplace_orders ADD COLUMN execution_mode TEXT DEFAULT 'pancakeswap_v2'`,
    `ALTER TABLE trade_orders ADD COLUMN commission_bnb REAL DEFAULT 0`,
    `ALTER TABLE trade_orders ADD COLUMN developer_wallet TEXT`,
    `ALTER TABLE trade_orders ADD COLUMN fee_basis TEXT`,
    `ALTER TABLE trade_orders ADD COLUMN swap_route TEXT`,
    `ALTER TABLE trade_orders ADD COLUMN dex_provider TEXT`,
    `ALTER TABLE trade_history ADD COLUMN commission_bnb REAL DEFAULT 0`,
    `ALTER TABLE trade_history ADD COLUMN developer_wallet TEXT`,
    `ALTER TABLE trade_history ADD COLUMN fee_basis TEXT`,
    `ALTER TABLE trade_history ADD COLUMN swap_route TEXT`,
    `ALTER TABLE trade_history ADD COLUMN dex_provider TEXT`,
    `ALTER TABLE developer_commissions ADD COLUMN developer_wallet TEXT`,
    `ALTER TABLE developer_commissions ADD COLUMN fee_basis TEXT`,
  ];

  const indexStatements = [
    // Indexes
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid)`,
    `CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)`,
    `CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone)`,
    `CREATE INDEX IF NOT EXISTS idx_users_wallet_address ON users(wallet_address)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_user_profiles_user_id ON user_profiles(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_user_wallets_user_id ON user_wallets(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_tx_hash ON deposits(tx_hash)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_reference ON deposits(reference)`,
    `CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON deposits(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawals_reference ON withdrawals(reference)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_withdrawals_tx_hash ON withdrawals(tx_hash)`,
    `CREATE INDEX IF NOT EXISTS idx_withdrawals_user_id ON withdrawals(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_reference ON transactions(reference)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_tx_hash ON transactions(tx_hash)`,
    `CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_reference ON wallet_transactions(reference)`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_tx_user_id ON wallet_transactions(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_tokens_contract ON tokens(contract_address)`,
    `CREATE INDEX IF NOT EXISTS idx_tokens_symbol ON tokens(symbol)`,
    `CREATE INDEX IF NOT EXISTS idx_token_holdings_user ON token_holdings(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_coin_creations_user ON coin_creations(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_orders_user ON marketplace_orders(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_creator ON tasks(creator_id)`,
    `CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_task_escrow_task ON task_escrow(task_id)`,
    `CREATE INDEX IF NOT EXISTS idx_task_escrow_employer ON task_escrow(employer_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_earner_accounts_user ON earner_accounts(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_employer_accounts_user ON employer_accounts(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_task_sub_task ON task_submissions(task_id)`,
    `CREATE INDEX IF NOT EXISTS idx_task_sub_worker ON task_submissions(worker_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_dev_comm_ref ON developer_commissions(source_reference)`,
    `CREATE INDEX IF NOT EXISTS idx_dev_comm_type ON developer_commissions(source_type)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_ref ON payment_receipts(reference)`,
    `CREATE INDEX IF NOT EXISTS idx_receipts_user ON payment_receipts(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_security_logs_created ON security_logs(created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_task_evidence_task ON task_evidence(task_id)`,
    `CREATE INDEX IF NOT EXISTS idx_task_evidence_user ON task_evidence(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_task_evidence_sub ON task_evidence(submission_id)`,
    `CREATE INDEX IF NOT EXISTS idx_enquiries_user ON enquiries(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status)`,
    `CREATE INDEX IF NOT EXISTS idx_enquiry_resp_enq ON enquiry_responses(enquiry_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_video_sellers_user ON video_sellers(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_video_sellers_status ON video_sellers(verification_status)`,
    `CREATE INDEX IF NOT EXISTS idx_performer_ver_seller ON performer_verifications(seller_id)`,
    `CREATE INDEX IF NOT EXISTS idx_consent_rec_seller ON consent_records(seller_id)`,
    `CREATE INDEX IF NOT EXISTS idx_consent_rec_listing ON consent_records(listing_id)`,
    `CREATE INDEX IF NOT EXISTS idx_video_listings_seller ON video_listings(seller_id)`,
    `CREATE INDEX IF NOT EXISTS idx_video_listings_mod ON video_listings(moderation_status)`,
    `CREATE INDEX IF NOT EXISTS idx_video_purchases_buyer ON video_purchases(buyer_user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_video_purchases_seller ON video_purchases(seller_id)`,
    `CREATE INDEX IF NOT EXISTS idx_video_access_user ON video_access(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_seller_payments_seller ON seller_payments(seller_id)`,
    `CREATE INDEX IF NOT EXISTS idx_content_reports_listing ON content_reports(listing_id)`,
    `CREATE INDEX IF NOT EXISTS idx_moderation_rec_entity ON moderation_records(entity_type, entity_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_user_locations_user ON user_locations(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_user_locations_status ON user_locations(verification_status, permission_status)`,
    `CREATE INDEX IF NOT EXISTS idx_user_locations_geo ON user_locations(country, state, city)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_location_perm_user ON location_permissions(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_location_ver_user ON location_verifications(user_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_location_hist_user ON location_update_history(user_id, created_at DESC)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_employers_user ON employers(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_earners_user ON earners(user_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_crypto_tokens_contract ON crypto_tokens(contract_address)`,
    `CREATE INDEX IF NOT EXISTS idx_crypto_tokens_symbol ON crypto_tokens(symbol)`,
    `CREATE INDEX IF NOT EXISTS idx_crypto_tx_user ON crypto_transactions(user_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_crypto_tx_token ON crypto_transactions(token_id)`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_tokens_contract ON marketplace_tokens(contract_address)`,
    `CREATE INDEX IF NOT EXISTS idx_mkt_tokens_symbol ON marketplace_tokens(symbol)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_trading_pairs_symbol ON trading_pairs(pair_symbol)`,
    `CREATE INDEX IF NOT EXISTS idx_trading_pairs_base ON trading_pairs(base_token_id)`,
    `CREATE INDEX IF NOT EXISTS idx_trade_orders_user ON trade_orders(user_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_trade_orders_status ON trade_orders(status)`,
    `CREATE INDEX IF NOT EXISTS idx_trade_history_user ON trade_history(user_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_trade_history_token ON trade_history(token_id)`,
    `CREATE INDEX IF NOT EXISTS idx_screenshot_sub_user ON screenshot_submissions(user_id, created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_screenshot_sub_task ON screenshot_submissions(task_id)`,
    `CREATE INDEX IF NOT EXISTS idx_referrals_referrer_id ON referrals(referrer_id)`,
    `CREATE INDEX IF NOT EXISTS idx_referrals_code ON referrals(referral_code)`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_conn_addr ON wallet_connections(wallet_address, status)`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_conn_user ON wallet_connections(user_id, updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_bal_addr ON wallet_balances(wallet_address)`,
    `CREATE INDEX IF NOT EXISTS idx_wallet_bal_user ON wallet_balances(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_comm_tx_ref ON commission_transactions(reference)`,
    `CREATE INDEX IF NOT EXISTS idx_comm_tx_created ON commission_transactions(created_at DESC)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_tok_meta_addr ON token_metadata(contract_address)`,
    `CREATE INDEX IF NOT EXISTS idx_tok_meta_sym ON token_metadata(symbol)`,
  ];

  const runChunkedBatch = async (sqlList: string[]) => {
    const chunkSize = 20;
    for (let i = 0; i < sqlList.length; i += chunkSize) {
      const chunk = sqlList.slice(i, i + chunkSize);
      if (typeof db.batch === 'function') {
        try {
          await db.batch(chunk.map((sql) => db.prepare(sql)));
          continue;
        } catch {
          // Fallback statement-by-statement if batch encounters a schema edge case
        }
      }
      for (const sql of chunk) {
        try {
          await db.prepare(sql).run();
        } catch (err: any) {
          console.error('[D1 Schema DDL Warning]', sql.slice(0, 90), err?.message || err);
        }
      }
    }
  };

  await runChunkedBatch(createTableStatements);

  for (const sql of alterTableStatements) {
    try {
      await db.prepare(sql).run();
    } catch (err: any) {
      const msg = String(err?.message || '').toLowerCase();
      if (!msg.includes('duplicate column')) {
        console.error('[D1 Alter Warning]', sql, err?.message || err);
      }
    }
  }

  await runChunkedBatch(indexStatements);

  // Non-destructive backfill into canonical mirror tables without deleting existing records
  for (const backfillSql of [
    `INSERT OR IGNORE INTO earners (id, user_id, email, full_name, phone, country, currency, referral_code, referred_by, is_activated, activated_at, total_earned_bnb, tasks_completed, created_at, updated_at)
     SELECT id, user_id, email, full_name, phone, country, currency, referral_code, referred_by, is_activated, activated_at, total_earned_bnb, tasks_completed, created_at, updated_at FROM earner_accounts`,
    `INSERT OR IGNORE INTO employers (id, user_id, email, contact_name, business_name, phone, country, currency, is_activated, activated_at, total_funded_bnb, total_escrowed_bnb, campaigns_created, created_at, updated_at)
     SELECT id, user_id, email, contact_name, business_name, phone, country, currency, is_activated, activated_at, total_funded_bnb, total_escrowed_bnb, campaigns_created, created_at, updated_at FROM employer_accounts`,
    `INSERT OR IGNORE INTO crypto_tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_by_user_id, created_at, updated_at)
     SELECT id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_by_user_id, created_at, updated_at FROM tokens`,
    `INSERT OR IGNORE INTO marketplace_tokens (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_by_user_id, created_at, updated_at)
     SELECT id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_by_user_id, created_at, updated_at FROM tokens`,
    `INSERT OR IGNORE INTO crypto_transactions (id, reference, tx_hash, user_id, email, side, token_id, contract_address, token_symbol, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, status, created_at, verified_at)
     SELECT id, reference, tx_hash, user_id, email, order_side, token_id, contract_address, token_symbol, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, status, created_at, verified_at FROM marketplace_orders WHERE token_id IS NOT NULL`,
    `INSERT OR IGNORE INTO trade_orders (id, reference, tx_hash, user_id, email, order_side, pair_symbol, token_id, contract_address, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, status, created_at, verified_at, updated_at)
     SELECT id, reference, tx_hash, user_id, email, COALESCE(order_side, 'buy'), COALESCE(token_symbol, 'TOKEN') || '/BNB', token_id, contract_address, CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN COALESCE(token_symbol, 'TOKEN') ELSE 'BNB' END, CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN 'BNB' ELSE COALESCE(token_symbol, 'TOKEN') END, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, CASE WHEN LOWER(COALESCE(status, '')) IN ('completed', 'verified', 'successful', 'settled') THEN 'successful' WHEN LOWER(COALESCE(status, '')) IN ('failed', 'reverted') THEN 'failed' ELSE 'pending' END, created_at, verified_at, COALESCE(verified_at, created_at) FROM marketplace_orders WHERE token_id IS NOT NULL`,
    `INSERT OR IGNORE INTO trade_history (id, order_id, reference, tx_hash, user_id, email, side, pair_symbol, token_id, contract_address, token_symbol, token_sold, token_purchased, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, status, created_at, settled_at)
     SELECT 'hist_' || SUBSTR(id, 1, 20), id, reference, tx_hash, user_id, email, COALESCE(order_side, 'buy'), COALESCE(token_symbol, 'TOKEN') || '/BNB', token_id, contract_address, token_symbol, CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN COALESCE(token_symbol, 'TOKEN') ELSE 'BNB' END, CASE WHEN LOWER(COALESCE(order_side, 'buy')) = 'sell' THEN 'BNB' ELSE COALESCE(token_symbol, 'TOKEN') END, token_amount, bnb_amount, fee_bnb, net_bnb, price_bnb, gas_fee_bnb, execution_mode, CASE WHEN LOWER(COALESCE(status, '')) IN ('completed', 'verified', 'successful', 'settled') THEN 'successful' WHEN LOWER(COALESCE(status, '')) IN ('failed', 'reverted') THEN 'failed' ELSE 'pending' END, created_at, verified_at FROM marketplace_orders WHERE token_id IS NOT NULL`,
    `INSERT OR IGNORE INTO screenshot_submissions (id, user_id, user_email, user_name, category, folder, cloudinary_image_id, task_id, public_id, secure_url, app_url, format, bytes, width, height, status, review_note, created_at, reviewed_at, updated_at)
     SELECT 'ss_' || SUBSTR(id, 1, 20), user_id, user_email, user_name, category, folder, id, related_id, public_id, secure_url, '/api/image/' || id, format, bytes, width, height, status, review_note, created_at, reviewed_at, COALESCE(reviewed_at, created_at) FROM cloudinary_images`,
  ]) {
    try {
      await db.prepare(backfillSql).run();
    } catch (err: any) {
      console.error('[D1 Backfill Warning]', backfillSql.slice(0, 75), err?.message || err);
    }
  }

  // Seed BSC Mainnet Network
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO supported_networks (id, chain_id, name, native_currency, symbol, rpc_url, explorer_url, required_confirmations, is_active, is_default, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)`
    )
    .bind(
      'net_bsc_mainnet',
      BSC_CHAIN_ID,
      'BNB Smart Chain Mainnet',
      'BNB',
      'BNB',
      DEFAULT_BNB_RPC_URL,
      BSC_EXPLORER_URL,
      DEFAULT_REQUIRED_CONFIRMATIONS,
      nowIso
    )
    .run()
    .catch(() => {});

  // Seed verified BSC Mainnet BEP-20 tokens into tokens, crypto_tokens, marketplace_tokens, and trading_pairs
  const seedStatements: any[] = [];
  for (const t of VERIFIED_BSC_SEED_TOKENS) {
    const addrLower = t.contract_address.toLowerCase();
    for (const tbl of ['tokens', 'crypto_tokens', 'marketplace_tokens']) {
      seedStatements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO ${tbl} (id, contract_address, name, symbol, decimals, logo_url, description, category, price_usd, price_bnb, market_cap_usd, change_24h, volume_24h_usd, is_verified, tradable, sellable, source, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            t.id,
            addrLower,
            t.name,
            t.symbol,
            t.decimals,
            t.logo_url,
            t.description,
            t.category,
            t.price_usd,
            t.price_bnb,
            t.market_cap_usd,
            t.change_24h,
            t.volume_24h_usd,
            t.is_verified,
            t.tradable,
            t.sellable,
            t.source,
            nowIso,
            nowIso
          )
      );
    }

    if (t.symbol !== 'WBNB') {
      seedStatements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO trading_pairs (id, pair_symbol, base_symbol, quote_symbol, base_token_id, quote_token_id, base_contract, quote_contract, dex_name, last_price_bnb, last_price_usd, is_active, created_at, updated_at)
             VALUES (?, ?, ?, 'BNB', ?, 'tok_bnb_native', ?, ?, 'PancakeSwap V2', ?, ?, 1, ?, ?)`
          )
          .bind(
            `pair_${t.symbol.toLowerCase()}_bnb`,
            `${t.symbol}/BNB`,
            t.symbol,
            t.id,
            addrLower,
            WBNB_ADDRESS.toLowerCase(),
            t.price_bnb,
            t.price_usd,
            nowIso,
            nowIso
          )
      );
    }
    if (t.symbol !== 'USDT') {
      seedStatements.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO trading_pairs (id, pair_symbol, base_symbol, quote_symbol, base_token_id, quote_token_id, base_contract, quote_contract, dex_name, last_price_bnb, last_price_usd, is_active, created_at, updated_at)
             VALUES (?, ?, ?, 'USDT', ?, 'tok_usdt_bsc', ?, ?, 'PancakeSwap V2', ?, ?, 1, ?, ?)`
          )
          .bind(
            `pair_${t.symbol.toLowerCase()}_usdt`,
            `${t.symbol}/USDT`,
            t.symbol,
            t.id,
            addrLower,
            USDT_BSC_ADDRESS.toLowerCase(),
            t.price_bnb,
            t.price_usd,
            nowIso,
            nowIso
          )
      );
    }
  }

  for (let i = 0; i < seedStatements.length; i += 25) {
    const chunk = seedStatements.slice(i, i + 25);
    if (typeof db.batch === 'function') {
      await db.batch(chunk).catch(async () => {
        for (const s of chunk) await s.run().catch(() => {});
      });
    } else {
      for (const s of chunk) await s.run().catch(() => {});
    }
  }

  // Seed default platform config settings
  const defaultSettings: Array<[string, string]> = [
    ['platform_fee_percent', String(PLATFORM_FEE_PERCENT)],
    ['coin_creation_fee_bnb', String(DEFAULT_COIN_CREATION_FEE_BNB)],
    ['required_confirmations', String(DEFAULT_REQUIRED_CONFIRMATIONS)],
    ['bnb_chain_id', String(BSC_CHAIN_ID)],
    ['bnb_rpc_url', DEFAULT_BNB_RPC_URL],
    ['bnb_receiving_wallet', ''],
    ['telegram_community_url', DEFAULT_TELEGRAM_COMMUNITY_URL],
    ['whatsapp_community_url', DEFAULT_WHATSAPP_COMMUNITY_URL],
  ];
  for (const [k, v] of defaultSettings) {
    await db
      .prepare(`INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)`)
      .bind(k, v, nowIso)
      .run()
      .catch(() => {});
  }

  // Upgrade previous 1.5% default setting to mandatory 30% commission setting cleanly
  await db
    .prepare(`UPDATE app_settings SET value = '30', updated_at = ? WHERE key = 'platform_fee_percent' AND value = '1.5'`)
    .bind(nowIso)
    .run()
    .catch(() => {});

  await db
    .prepare(`INSERT OR IGNORE INTO admin_users (id, email, role) VALUES (?, ?, ?)`)
    .bind('admin_primary', 'bunnysusanfabio@gmail.com', 'superadmin')
    .run()
    .catch(() => {});

    schemaMigrated = true;
  })().finally(() => {
    schemaInitPromise = null;
  });

  return schemaInitPromise;
}

export async function getPlatformConfig(db: any, env?: any) {
  const resolved = resolveServerEnv(env);
  let feePercent = PLATFORM_FEE_PERCENT;
  let coinCreationFeeBnb = DEFAULT_COIN_CREATION_FEE_BNB;
  let requiredConfirmations = DEFAULT_REQUIRED_CONFIRMATIONS;
  let rpcUrl = resolved.BNB_RPC_URL;
  let receivingWallet = resolved.BNB_RECEIVING_WALLET;
  let chainId = Number(resolved.BNB_CHAIN_ID) || BSC_CHAIN_ID;
  let telegramCommunityUrl = DEFAULT_TELEGRAM_COMMUNITY_URL;
  let whatsappCommunityUrl = DEFAULT_WHATSAPP_COMMUNITY_URL;

  if (db) {
    await ensureDatabaseSchema(db);
    const now = Date.now();
    let map: Record<string, string> | null =
      platformConfigCache && now - platformConfigCache.fetchedAt < 30_000
        ? platformConfigCache.map
        : null;

    if (!map) {
      const res = await db.prepare('SELECT key, value FROM app_settings').all().catch(() => null);
      map = {};
      for (const r of res?.results || []) map[r.key] = String(r.value || '');
      platformConfigCache = { fetchedAt: now, map };
    }

    if (map.platform_fee_percent !== undefined && map.platform_fee_percent !== '') {
      const parsed = Number(map.platform_fee_percent);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 50) feePercent = parsed;
    }
    if (map.coin_creation_fee_bnb !== undefined && map.coin_creation_fee_bnb !== '') {
      const parsed = Number(map.coin_creation_fee_bnb);
      if (Number.isFinite(parsed) && parsed >= 0) coinCreationFeeBnb = parsed;
    }
    if (map.required_confirmations) {
      const parsed = Number(map.required_confirmations);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 30) requiredConfirmations = parsed;
    }
    if (map.bnb_rpc_url && isValidSafeRpcUrl(map.bnb_rpc_url)) {
      rpcUrl = map.bnb_rpc_url.trim();
    }
    if (map.bnb_receiving_wallet && isValidEvmAddress(map.bnb_receiving_wallet)) {
      receivingWallet = map.bnb_receiving_wallet.trim();
    }
    if (map.bnb_chain_id && Number(map.bnb_chain_id) > 0) {
      chainId = Number(map.bnb_chain_id);
    }
    if (map.telegram_community_url) {
      telegramCommunityUrl = getSafeCommunityHref(map.telegram_community_url, 'telegram');
    }
    if (map.whatsapp_community_url) {
      whatsappCommunityUrl = getSafeCommunityHref(map.whatsapp_community_url, 'whatsapp');
    }
  }

  return {
    chainId,
    rpcUrl,
    receivingWallet,
    walletConnectProjectId: resolved.WALLETCONNECT_PROJECT_ID || '',
    platformFeePercent: feePercent,
    coinCreationFeeBnb,
    requiredConfirmations,
    explorerUrl: BSC_EXPLORER_URL,
    telegramCommunityUrl,
    whatsappCommunityUrl,
  };
}

export async function ensureUserRecord(
  db: any,
  userId: string,
  email: string,
  name: string = '',
  walletAddress?: string,
  options?: {
    role?: 'earner' | 'employer' | 'creator' | 'admin';
    businessName?: string;
    phone?: string;
    country?: string;
    currency?: string;
    referralCode?: string;
    referredBy?: string;
    emailVerified?: boolean;
    isAdmin?: boolean;
  }
): Promise<void> {
  if (!db || !userId) return;
  const displayName = name || email?.split('@')[0] || 'Member';
  const safeEmail = email || `${userId}@intercooler.user`;
  const nowIso = new Date().toISOString();
  const isAdmin = Boolean(options?.isAdmin) || safeEmail.toLowerCase() === 'bunnysusanfabio@gmail.com';
  const resolvedRole: 'earner' | 'employer' | 'creator' | 'admin' = isAdmin
    ? 'admin'
    : options?.role === 'employer'
      ? 'employer'
      : options?.role === 'creator'
        ? 'creator'
        : 'earner';
  const ownRefCode = options?.referralCode || `INT-${userId.slice(0, 6).toUpperCase()}`;

  await db
    .prepare(
      `INSERT OR IGNORE INTO users (
         id, firebase_uid, name, full_name, business_name, email, phone, role, requested_role,
         payment_status, status, account_status, wallet_address, balance, bnb_balance,
         country, currency, referral_code, referred_by, email_verified, is_activated, created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'active', ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      userId,
      userId,
      displayName,
      displayName,
      options?.businessName || null,
      safeEmail,
      options?.phone || '',
      resolvedRole,
      resolvedRole,
      isAdmin ? 'paid' : 'unpaid',
      walletAddress || null,
      options?.country || 'NG',
      options?.currency || 'NGN',
      ownRefCode,
      options?.referredBy || null,
      options?.emailVerified ? 1 : 0,
      isAdmin ? 1 : 0,
      nowIso,
      nowIso
    )
    .run()
    .catch(() => {});

  await db
    .prepare(
      `INSERT OR IGNORE INTO user_roles (id, user_id, role, assigned_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .bind(`rol_${userId.slice(0, 22)}`, userId, resolvedRole, isAdmin ? 'system_admin' : 'self_signup', nowIso, nowIso)
    .run()
    .catch(() => {});

  await db
    .prepare(
      `INSERT OR IGNORE INTO user_profiles (
         id, user_id, full_name, business_name, email, phone, country, currency, referral_code, referred_by, email_verified, is_activated, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      `prof_${userId.slice(0, 20)}`,
      userId,
      displayName,
      options?.businessName || null,
      safeEmail,
      options?.phone || '',
      options?.country || 'NG',
      options?.currency || 'NGN',
      ownRefCode,
      options?.referredBy || null,
      options?.emailVerified ? 1 : 0,
      isAdmin ? 1 : 0,
      nowIso,
      nowIso
    )
    .run()
    .catch(() => {});

  if (resolvedRole === 'employer') {
    await db
      .prepare(
        `INSERT OR IGNORE INTO employer_accounts (
           id, user_id, email, contact_name, business_name, phone, country, currency, is_activated, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `emp_${userId.slice(0, 22)}`,
        userId,
        safeEmail,
        displayName,
        options?.businessName || null,
        options?.phone || '',
        options?.country || 'NG',
        options?.currency || 'NGN',
        isAdmin ? 1 : 0,
        nowIso,
        nowIso
      )
      .run()
      .catch(() => {});
    await db
      .prepare(
        `INSERT OR IGNORE INTO employers (
           id, user_id, email, contact_name, business_name, phone, country, currency, is_activated, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `emp_${userId.slice(0, 22)}`,
        userId,
        safeEmail,
        displayName,
        options?.businessName || null,
        options?.phone || '',
        options?.country || 'NG',
        options?.currency || 'NGN',
        isAdmin ? 1 : 0,
        nowIso,
        nowIso
      )
      .run()
      .catch(() => {});
  } else if (resolvedRole === 'earner') {
    await db
      .prepare(
        `INSERT OR IGNORE INTO earner_accounts (
           id, user_id, email, full_name, phone, country, currency, referral_code, referred_by, is_activated, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `ern_${userId.slice(0, 22)}`,
        userId,
        safeEmail,
        displayName,
        options?.phone || '',
        options?.country || 'NG',
        options?.currency || 'NGN',
        ownRefCode,
        options?.referredBy || null,
        isAdmin ? 1 : 0,
        nowIso,
        nowIso
      )
      .run()
      .catch(() => {});
    await db
      .prepare(
        `INSERT OR IGNORE INTO earners (
           id, user_id, email, full_name, phone, country, currency, referral_code, referred_by, is_activated, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `ern_${userId.slice(0, 22)}`,
        userId,
        safeEmail,
        displayName,
        options?.phone || '',
        options?.country || 'NG',
        options?.currency || 'NGN',
        ownRefCode,
        options?.referredBy || null,
        isAdmin ? 1 : 0,
        nowIso,
        nowIso
      )
      .run()
      .catch(() => {});
  }

  await db
    .prepare(
      `INSERT OR IGNORE INTO wallets (id, user_id, balance, bnb_balance, wallet_address, currency, updated_at)
       VALUES (?, ?, 0, 0, ?, 'BNB', ?)`
    )
    .bind(`wal_${userId.slice(0, 24)}`, userId, walletAddress || null, nowIso)
    .run()
    .catch(() => {});

  await db
    .prepare(
      `INSERT OR IGNORE INTO user_wallets (
         id, user_id, available_balance, pending_balance, locked_budget_balance, total_balance,
         total_earnings, total_deposits, total_withdrawals, wallet_address, currency, updated_at
       ) VALUES (?, ?, 0, 0, 0, 0, 0, 0, 0, ?, 'BNB', ?)`
    )
    .bind(`uwal_${userId.slice(0, 22)}`, userId, walletAddress || null, nowIso)
    .run()
    .catch(() => {});

  if (options?.referredBy) {
    const cleanRef = String(options.referredBy).trim().toUpperCase();
    if (cleanRef && cleanRef !== ownRefCode.toUpperCase()) {
      const referrer: any = await db
        .prepare('SELECT id FROM users WHERE UPPER(referral_code) = ? AND id != ? LIMIT 1')
        .bind(cleanRef, userId)
        .first()
        .catch(() => null);
      if (referrer?.id) {
        await db
          .prepare(
            `INSERT OR IGNORE INTO referrals (id, referrer_id, referred_user_id, referral_code, reward, status, created_at)
             VALUES (?, ?, ?, ?, 0, 'registered', ?)`
          )
          .bind(`ref_${userId.slice(0, 22)}`, referrer.id, userId, cleanRef, nowIso)
          .run()
          .catch(() => {});
      }
    }
  }
}

export async function syncUserWallet(
  db: any,
  userId: string,
  explicitBnbBalance?: number,
  walletAddress?: string | null
): Promise<void> {
  if (!db || !userId) return;
  const row: any = await db
    .prepare(
      `SELECT bnb_balance, balance, pending_balance, locked_budget_balance, total_earned, total_deposited, total_withdrawn, wallet_address
       FROM users WHERE id = ?`
    )
    .bind(userId)
    .first()
    .catch(() => null);

  let bnbBalance = explicitBnbBalance;
  let addr = walletAddress;
  if (typeof bnbBalance !== 'number' || !Number.isFinite(bnbBalance)) {
    bnbBalance = Number(row?.bnb_balance ?? row?.balance ?? 0);
  }
  if (addr === undefined) {
    addr = row?.wallet_address || null;
  }

  const pendingBal = Number(row?.pending_balance || 0);
  const lockedBal = Number(row?.locked_budget_balance || 0);
  const totalBal = Math.round((bnbBalance + pendingBal + lockedBal) * 1e8) / 1e8;
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO wallets (id, user_id, balance, bnb_balance, wallet_address, currency, updated_at)
       VALUES (?, ?, ?, ?, ?, 'BNB', ?)
       ON CONFLICT(user_id) DO UPDATE SET
         balance = excluded.balance,
         bnb_balance = excluded.bnb_balance,
         wallet_address = COALESCE(excluded.wallet_address, wallets.wallet_address),
         currency = 'BNB',
         updated_at = excluded.updated_at`
    )
    .bind(`wal_${userId.slice(0, 24)}`, userId, bnbBalance, bnbBalance, addr || null, nowIso)
    .run()
    .catch(() => {});

  await db
    .prepare(
      `INSERT INTO user_wallets (
         id, user_id, available_balance, pending_balance, locked_budget_balance, total_balance,
         total_earnings, total_deposits, total_withdrawals, wallet_address, currency, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BNB', ?)
       ON CONFLICT(user_id) DO UPDATE SET
         available_balance = excluded.available_balance,
         pending_balance = excluded.pending_balance,
         locked_budget_balance = excluded.locked_budget_balance,
         total_balance = excluded.total_balance,
         total_earnings = excluded.total_earnings,
         total_deposits = excluded.total_deposits,
         total_withdrawals = excluded.total_withdrawals,
         wallet_address = COALESCE(excluded.wallet_address, user_wallets.wallet_address),
         updated_at = excluded.updated_at`
    )
    .bind(
      `uwal_${userId.slice(0, 22)}`,
      userId,
      bnbBalance,
      pendingBal,
      lockedBal,
      totalBal,
      Number(row?.total_earned || 0),
      Number(row?.total_deposited || 0),
      Number(row?.total_withdrawn || 0),
      addr || null,
      nowIso
    )
    .run()
    .catch(() => {});
}

export async function recordSecurityLog(
  db: any,
  params: {
    userId?: string | null;
    userEmail?: string | null;
    eventType: string;
    severity?: 'info' | 'warning' | 'critical';
    ipAddress?: string | null;
    txHash?: string | null;
    details: string;
  }
): Promise<void> {
  if (!db) return;
  const id = `sec_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  await db
    .prepare(
      `INSERT INTO security_logs (id, user_id, user_email, event_type, severity, ip_address, tx_hash, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      params.userId || null,
      params.userEmail || null,
      params.eventType,
      params.severity || 'info',
      params.ipAddress || null,
      params.txHash || null,
      params.details,
      new Date().toISOString()
    )
    .run()
    .catch(() => {});
}

export async function createNotification(
  db: any,
  userId: string,
  title: string,
  message: string,
  notificationType: string = 'info'
): Promise<void> {
  if (!db || !userId) return;
  const id = `ntf_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, title, message, notification_type, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    )
    .bind(id, userId, title, message, notificationType, new Date().toISOString())
    .run()
    .catch(() => {});
}

export function requireDatabaseResponse(corsHeaders: Record<string, string>): Response;
export function requireDatabaseResponse(
  env: ServerRuntimeEnv | any,
  corsHeaders: Record<string, string>
): Response | null;
export function requireDatabaseResponse(
  envOrCors: any,
  maybeCors?: Record<string, string>
): Response | null {
  if (maybeCors !== undefined) {
    if (envOrCors?.DB) return null;
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Server SQL database binding is not configured in this deployment.',
      }),
      {
        status: 503,
        headers: { ...maybeCors, 'Content-Type': 'application/json' },
      }
    );
  }

  return new Response(
    JSON.stringify({
      success: false,
      error: 'Server SQL database binding is not configured in this deployment.',
    }),
    {
      status: 503,
      headers: { ...(envOrCors || {}), 'Content-Type': 'application/json' },
    }
  );
}

let cachedMediaSecret: string | null = null;

export async function getMediaSigningSecret(db: any, env?: any): Promise<string> {
  const resolved = resolveServerEnv(env);
  const direct = String(
    env?.MEDIA_SIGNING_SECRET ||
      resolved.MEDIA_SIGNING_SECRET ||
      resolved.CLOUDINARY_API_SECRET ||
      ''
  ).trim();
  if (direct && !direct.includes('YOUR_') && !direct.includes('REPLACE_WITH')) {
    return direct;
  }
  if (cachedMediaSecret) return cachedMediaSecret;

  if (db) {
    await ensureDatabaseSchema(db);
    const existing: any = await db
      .prepare('SELECT value FROM app_settings WHERE key = ?')
      .bind('media_token_secret')
      .first()
      .catch(() => null);
    if (existing?.value && String(existing.value).length >= 32) {
      cachedMediaSecret = String(existing.value);
      return cachedMediaSecret;
    }

    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const generated = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    await db
      .prepare('INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)')
      .bind('media_token_secret', generated, new Date().toISOString())
      .run()
      .catch(() => {});
    const after: any = await db
      .prepare('SELECT value FROM app_settings WHERE key = ?')
      .bind('media_token_secret')
      .first()
      .catch(() => null);
    cachedMediaSecret = String(after?.value || generated);
    return cachedMediaSecret;
  }

  const ephemeral = new Uint8Array(32);
  crypto.getRandomValues(ephemeral);
  cachedMediaSecret = Array.from(ephemeral)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return cachedMediaSecret;
}

