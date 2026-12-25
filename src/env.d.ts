/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PUBLIC_BNB_CHAIN_ID?: string;
  readonly PUBLIC_BNB_RECEIVING_WALLET?: string;
  readonly VITE_WALLET_CONNECT_PROJECT_ID?: string;
  readonly VITE_WALLETCONNECT_PROJECT_ID?: string;
  readonly VITE_PROJECT_ID?: string;
  readonly PUBLIC_WALLETCONNECT_PROJECT_ID?: string;
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] | Record<string, unknown> }) => Promise<any>;
  on?: (event: string, listener: (...args: any[]) => void) => void;
  removeListener?: (event: string, listener: (...args: any[]) => void) => void;
  isMetaMask?: boolean;
  providers?: Eip1193Provider[];
}

interface Window {
  __TRADE_CONFIG__?: {
    chainId: number;
    receivingWallet: string;
    walletConnectProjectId: string;
    googleMapsApiKey?: string;
  };
  __INTERCOOLER_CONFIG__?: {
    chainId: number;
    receivingWallet: string;
    walletConnectProjectId: string;
    googleMapsApiKey?: string;
  };
  ethereum?: Eip1193Provider;
}
