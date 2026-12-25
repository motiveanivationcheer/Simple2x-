declare module 'astro:env/client' {
	export const PUBLIC_BNB_CHAIN_ID: string;	
	export const PUBLIC_BNB_RECEIVING_WALLET: string | undefined;	
	export const PUBLIC_WALLETCONNECT_PROJECT_ID: string | undefined;	
	export const VITE_WALLET_CONNECT_PROJECT_ID: string | undefined;	
}declare module 'astro:env/server' {
	export const BNB_RPC_URL: string;	
	export const BNB_RECEIVING_WALLET: string | undefined;	
	export const BNB_CHAIN_ID: string;	
	export const WALLETCONNECT_PROJECT_ID: string | undefined;	
	export const FIREBASE_PROJECT_ID: string;	
}