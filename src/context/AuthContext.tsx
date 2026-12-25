import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  auth,
  googleProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut,
  signInWithPopup,
  onAuthStateChanged,
  type FirebaseUser,
} from '../firebase';
import type {
  AccountRole,
  UserProfile,
  BnbPublicConfig,
  TokenHolding,
  WalletTransactionRecord,
  UserLocationPayload,
  Web3EnvironmentInfo,
  WalletTokenBalanceItem,
} from '../types';
import {
  BSC_CHAIN_ID,
  WEB3_PROVIDERS_CHANGED_EVENT,
  connectEvmWallet,
  connectSolanaWallet,
  detectWeb3Environment,
  disconnectActiveWeb3Wallet,
  disconnectSolanaWallet,
  ensureBscMainnetNetwork,
  getActiveWeb3Provider,
  readOnChainBnbBalance,
  requestEip6963ProvidersOnce,
  signWalletOwnershipMessage,
  switchToNetwork,
  type WalletProviderMode,
} from '../utils/web3Wallet';
import { getNetworkByChainId, SOLANA_MAINNET_CHAIN_ID } from '../lib/chains';
import {
  DEFAULT_TELEGRAM_COMMUNITY_URL,
  DEFAULT_WHATSAPP_COMMUNITY_URL,
} from '../utils/communityLinks';
import { installGmpQuotaDefenseListeners } from '../utils/mapsConfig';
import { fetchWithTimeout } from '../utils/http';

export const ADMIN_EMAIL = 'bunnysusanfabio@gmail.com';

export function isUserAdminEmail(email?: string | null): boolean {
  return String(email || '').trim().toLowerCase() === ADMIN_EMAIL;
}

export function getPostLoginRoute(params: {
  isAdmin?: boolean;
  isActivated?: boolean;
  role?: AccountRole | string | null;
}): string {
  if (params.isAdmin || params.role === 'admin') return '/admin/dashboard';
  if (!params.isActivated) return '/activate-account';
  if (params.role === 'employer') return '/employer/dashboard';
  if (params.role === 'creator') return '/dashboard';
  return '/earner/dashboard';
}

const DEFAULT_PUBLIC_CONFIG: BnbPublicConfig = {
  brandName: 'SIMPLE 2X',
  chainId: BSC_CHAIN_ID,
  networkName: 'BNB Smart Chain Mainnet',
  nativeCurrency: 'BNB',
  explorerUrl: 'https://bscscan.com',
  receivingWallet: '',
  walletConnectProjectId: '',
  walletConnectEnabled: false,
  platformFeePercent: 30,
  coinCreationFeeBnb: 0.015,
  requiredConfirmations: 2,
  pancakeRouter: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
  bnbUsd: 615,
  priceSource: 'cached',
  telegramCommunityUrl: DEFAULT_TELEGRAM_COMMUNITY_URL,
  whatsappCommunityUrl: DEFAULT_WHATSAPP_COMMUNITY_URL,
  gasEstimate: {
    gasPriceGwei: 1.0,
    stdTransferBnb: 0.000021,
    swapEstimateBnb: 0.000165,
    deployEstimateBnb: 0.00095,
  },
};

function getInitialPublicConfig(): BnbPublicConfig {
  if (typeof window === 'undefined') return DEFAULT_PUBLIC_CONFIG;
  const w = (window as any).__TRADE_CONFIG__ || (window as any).__INTERCOOLER_CONFIG__ || {};
  return {
    ...DEFAULT_PUBLIC_CONFIG,
    chainId: Number(w.chainId || DEFAULT_PUBLIC_CONFIG.chainId),
    receivingWallet: String(w.receivingWallet || ''),
    walletConnectProjectId: String(w.walletConnectProjectId || ''),
    walletConnectEnabled: Boolean(w.walletConnectProjectId),
    explorerUrl: String(w.explorerUrl || DEFAULT_PUBLIC_CONFIG.explorerUrl),
    platformFeePercent: Number(w.platformFeePercent ?? DEFAULT_PUBLIC_CONFIG.platformFeePercent),
    coinCreationFeeBnb: Number(w.coinCreationFeeBnb ?? DEFAULT_PUBLIC_CONFIG.coinCreationFeeBnb),
    requiredConfirmations: Number(w.requiredConfirmations ?? DEFAULT_PUBLIC_CONFIG.requiredConfirmations),
    telegramCommunityUrl: String(w.telegramCommunityUrl || DEFAULT_TELEGRAM_COMMUNITY_URL),
    whatsappCommunityUrl: String(w.whatsappCommunityUrl || DEFAULT_WHATSAPP_COMMUNITY_URL),
  };
}

export interface AuthActionResult {
  success: boolean;
  error?: string;
  isAdmin?: boolean;
  isActivated?: boolean;
  role?: AccountRole;
  emailVerificationSent?: boolean;
}

interface AuthContextType {
  firebaseUser: FirebaseUser | null;
  userProfile: UserProfile | null;
  publicConfig: BnbPublicConfig;
  holdings: TokenHolding[];
  isAdmin: boolean;
  isActivated: boolean;
  loading: boolean;
  authError: string | null;
  currentRoute: string;
  navigate: (route: string) => void;
  getAuthHeaders: () => Promise<Record<string, string>>;
  authFetch: (url: string, init?: RequestInit) => Promise<Response>;
  refreshPublicConfig: () => Promise<BnbPublicConfig>;
  loginWithEmail: (email: string, pass: string, rememberMe?: boolean) => Promise<AuthActionResult>;
  loginWithIdentifier: (identifier: string, pass: string, rememberMe?: boolean) => Promise<AuthActionResult>;
  registerWithEmail: (
    email: string,
    pass: string,
    fullName: string,
    phone?: string,
    options?: {
      country?: string;
      currency?: string;
      referralCode?: string;
      role?: 'earner' | 'employer' | 'creator';
      businessName?: string;
      location?: UserLocationPayload | null;
    }
  ) => Promise<AuthActionResult>;
  loginWithGoogle: (options?: {
    role?: 'earner' | 'employer' | 'creator';
    businessName?: string;
    country?: string;
    currency?: string;
    location?: UserLocationPayload | null;
  }) => Promise<AuthActionResult>;
  resendVerificationEmail: () => Promise<{ success: boolean; message: string }>;
  resetPassword: (email: string) => Promise<{ success: boolean; message: string }>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
  saveAvatarUrl: (avatarUrl: string) => Promise<{ success: boolean; error?: string }>;
  fetchWalletBalance: () => Promise<number | null>;
  fetchWalletTransactions: () => Promise<WalletTransactionRecord[]>;
  recordPendingDeposit: (txHash: string, amountBnb: number, fromAddress?: string) => Promise<{ success: boolean; deposit?: any; error?: string }>;
  verifyBnbDeposit: (txHash: string, expectedAmountBnb?: number) => Promise<{ success: boolean; pending?: boolean; failed?: boolean; depositStatus?: string; deposit?: any; balance?: number; error?: string }>;
  submitWithdrawal: (
    amount: number,
    destinationAddress: string
  ) => Promise<{ success: boolean; withdrawal?: any; balance?: number; error?: string }>;
  walletAddress: string | null;
  walletChainId: number | null;
  walletProviderType: WalletProviderMode | null;
  selectedChainId: number;
  setSelectedChainId: (chainId: number) => void;
  solanaWalletAddress: string | null;
  solanaProviderName: string | null;
  walletVerified: boolean;
  verifyingWallet: boolean;
  onChainBnb: number;
  walletTokenBalances: WalletTokenBalanceItem[];
  web3Env: Web3EnvironmentInfo;
  connectingWallet: boolean;
  walletError: string | null;
  connectWallet: (mode: WalletProviderMode, options?: { eip6963Uuid?: string; targetChainId?: number }) => Promise<string | null>;
  disconnectWallet: () => Promise<void>;
  verifyWalletOwnership: () => Promise<{ success: boolean; error?: string }>;
  refreshOnChainBnb: () => Promise<number>;
  refreshWalletTokenBalances: (addrOverride?: string) => Promise<WalletTokenBalanceItem[]>;
  switchWalletToBsc: () => Promise<number>;
  switchWalletNetwork: (targetChainId: number) => Promise<number>;
}

export function getRouteFromLocation(): string {
  if (typeof window === 'undefined') return '/';
  const rawPath = window.location.pathname.replace(/\/+/g, '/').split('?')[0];
  return rawPath && rawPath !== '' ? rawPath : '/';
}

function mapDbUserToProfile(u: any, fallbackId: string, fallbackName: string, fallbackEmail: string): UserProfile {
  const email = u?.email || fallbackEmail || '';
  const isAdmin = isUserAdminEmail(email) || u?.role === 'admin';
  const normalizedRole: AccountRole = isAdmin
    ? 'admin'
    : u?.role === 'employer'
    ? 'employer'
    : u?.role === 'creator'
    ? 'creator'
    : 'earner';
  const bal = Number(u?.bnb_balance ?? u?.balance ?? 0);
  const pendingBal = Number(u?.pending_balance ?? 0);
  const lockedBal = Number(u?.locked_budget_balance ?? 0);
  const activated = isAdmin || Number(u?.is_activated ?? 0) === 1;
  return {
    uid: u?.id || fallbackId,
    name: u?.name || u?.full_name || fallbackName || email.split('@')[0] || 'Account Holder',
    full_name: u?.full_name || u?.name || fallbackName || 'Account Holder',
    business_name: u?.business_name || null,
    email,
    phone: u?.phone || '',
    country: u?.country || 'NG',
    currency: u?.currency || 'NGN',
    referral_code: u?.referral_code || '',
    referred_by: u?.referred_by || null,
    role: normalizedRole,
    account_status: u?.account_status === 'suspended' || u?.status === 'suspended' ? 'suspended' : 'active',
    is_activated: activated,
    activated_at: u?.activated_at || null,
    email_verified: Number(u?.email_verified ?? 0) === 1,
    wallet_address: u?.wallet_address || null,
    avatar_url: u?.avatar_url || null,
    balance: bal,
    bnb_balance: bal,
    pending_balance: pendingBal,
    locked_budget_balance: lockedBal,
    total_balance: bal + pendingBal + lockedBal,
    total_deposited: Number(u?.total_deposited || 0),
    total_withdrawn: Number(u?.total_withdrawn || 0),
    total_earned: Number(u?.total_earned || 0),
    total_fees_paid: Number(u?.total_fees_paid || 0),
    is_verified: true,
    created_at: u?.created_at,
  };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const firebaseUserRef = useRef<FirebaseUser | null>(null);
  firebaseUserRef.current = firebaseUser;
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [publicConfig, setPublicConfig] = useState<BnbPublicConfig>(getInitialPublicConfig);
  const [holdings, setHoldings] = useState<TokenHolding[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [currentRoute, setCurrentRoute] = useState<string>(getRouteFromLocation);

  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const walletAddressRef = useRef<string | null>(null);
  walletAddressRef.current = walletAddress;
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [walletProviderType, setWalletProviderType] = useState<WalletProviderMode | null>(null);
  const [selectedChainId, setSelectedChainIdState] = useState<number>(() => {
    if (typeof window === 'undefined') return BSC_CHAIN_ID;
    try {
      const saved = Number(window.localStorage.getItem('s2x_selected_chain_id') || BSC_CHAIN_ID);
      return getNetworkByChainId(saved) ? saved : BSC_CHAIN_ID;
    } catch {
      return BSC_CHAIN_ID;
    }
  });
  const [solanaWalletAddress, setSolanaWalletAddress] = useState<string | null>(null);
  const [solanaProviderName, setSolanaProviderName] = useState<string | null>(null);
  const [walletVerified, setWalletVerified] = useState<boolean>(false);
  const [verifyingWallet, setVerifyingWallet] = useState<boolean>(false);
  const [onChainBnb, setOnChainBnb] = useState<number>(0);
  const [walletTokenBalances, setWalletTokenBalances] = useState<WalletTokenBalanceItem[]>([]);
  const [web3Env, setWeb3Env] = useState<Web3EnvironmentInfo>(() => detectWeb3Environment());
  const [providerEpoch, setProviderEpoch] = useState<number>(0);
  const [connectingWallet, setConnectingWallet] = useState<boolean>(false);
  const [walletError, setWalletError] = useState<string | null>(null);

  const setSelectedChainId = useCallback((chainId: number) => {
    if (!getNetworkByChainId(chainId)) return;
    setSelectedChainIdState(chainId);
    try {
      window.localStorage.setItem('s2x_selected_chain_id', String(chainId));
    } catch {}
  }, []);

  const isAdmin = isUserAdminEmail(firebaseUser?.email || userProfile?.email);
  const isActivated = isAdmin || Boolean(userProfile?.is_activated);

  const navigate = useCallback((route: string) => {
    const cleanRoute = route.startsWith('/') ? route : `/${route}`;
    if (typeof window !== 'undefined') {
      window.location.href = cleanRoute;
    }
    setCurrentRoute(cleanRoute.split('?')[0]);
  }, []);

  const refreshPublicConfig = useCallback(async (): Promise<BnbPublicConfig> => {
    try {
      const res = await fetchWithTimeout(`/api/config/public?_=${Date.now()}`, { cache: 'no-store' }, 8000);
      if (res.ok) {
        const data = await res.json();
        if (data?.success) {
          const next: BnbPublicConfig = {
            ...DEFAULT_PUBLIC_CONFIG,
            ...data,
            brandName: 'SIMPLE 2X',
          };
          setPublicConfig(next);
          return next;
        }
      }
    } catch {}
    return getInitialPublicConfig();
  }, []);

  useEffect(() => {
    installGmpQuotaDefenseListeners();
    refreshPublicConfig();
  }, [refreshPublicConfig]);

  const getAuthHeaders = useCallback(
    async (forceRefresh: boolean = false): Promise<Record<string, string>> => {
      if (!auth.currentUser && !firebaseUserRef.current) {
        await auth.authStateReady().catch(() => {});
      }
      const user = auth.currentUser || firebaseUserRef.current;
      if (!user) return {};
      try {
        const token = await user.getIdToken(forceRefresh);
        return token ? { Authorization: `Bearer ${token}` } : {};
      } catch {
        return {};
      }
    },
    []
  );

  const authFetch = useCallback(
    async (url: string, init: RequestInit = {}): Promise<Response> => {
      const makeRequest = async (forceRefresh: boolean) => {
        const authHeaders = await getAuthHeaders(forceRefresh);
        const mergedHeaders = new Headers(init.headers || {});
        if (authHeaders.Authorization) {
          mergedHeaders.set('Authorization', authHeaders.Authorization);
        }
        return fetchWithTimeout(url, { ...init, headers: mergedHeaders }, 20000);
      };
      const res = await makeRequest(false);
      if (res.status === 401 && (auth.currentUser || firebaseUserRef.current)) {
        return makeRequest(true);
      }
      return res;
    },
    [getAuthHeaders]
  );

  const syncUserWithDb = useCallback(
    async (
      user: FirebaseUser,
      options?: {
        name?: string;
        phone?: string;
        country?: string;
        currency?: string;
        referralCode?: string;
        role?: 'earner' | 'employer' | 'creator';
        businessName?: string;
        location?: UserLocationPayload | null;
      }
    ): Promise<UserProfile> => {
      const token = await user.getIdToken().catch(() => '');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      try {
        const res = await fetchWithTimeout(
          '/api/users/sync',
          {
            method: 'POST',
            headers,
            cache: 'no-store',
            body: JSON.stringify({
              name: options?.name || user.displayName || user.email?.split('@')[0] || 'Account Holder',
              email: user.email || '',
              phone: options?.phone || '',
              country: options?.country || undefined,
              currency: options?.currency || undefined,
              referralCode: options?.referralCode || undefined,
              role: options?.role || undefined,
              accountRole: options?.role || undefined,
              businessName: options?.businessName || undefined,
              location: options?.location || undefined,
              email_verified: user.emailVerified,
            }),
          },
          10000
        );
        if (res.ok) {
          const data = await res.json();
          if (data?.user) {
            const profile = mapDbUserToProfile(
              data.user,
              user.uid,
              options?.name || user.displayName || 'Account Holder',
              user.email || ''
            );
            setUserProfile(profile);
            if (profile.wallet_address && !walletAddressRef.current) {
              setWalletAddress(profile.wallet_address);
            }
            return profile;
          }
        }
      } catch {}

      const fallback = mapDbUserToProfile(
        options?.role ? { role: options.role, business_name: options.businessName } : null,
        user.uid,
        options?.name || user.displayName || 'Account Holder',
        user.email || ''
      );
      setUserProfile(fallback);
      return fallback;
    },
    []
  );

  const fetchWalletBalance = useCallback(async (userOverride?: FirebaseUser | null): Promise<number | null> => {
    const activeUser = userOverride || auth.currentUser || firebaseUserRef.current;
    if (!activeUser) return null;
    try {
      const token = await activeUser.getIdToken().catch(() => '');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetchWithTimeout(
        `/api/wallet/balance?onchain=1&_=${Date.now()}`,
        {
          cache: 'no-store',
          headers,
        },
        10000
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.success) {
          const liveBal = Number(data.bnb_balance ?? data.balance ?? 0);
          const pendingBal = Number(data.pending_balance ?? 0);
          const lockedBal = Number(data.locked_budget_balance ?? 0);
          setHoldings(Array.isArray(data.holdings) ? data.holdings : []);
          if (typeof data.onChainBnbBalance === 'number') {
            setOnChainBnb(data.onChainBnbBalance);
          }
          setUserProfile((prev) =>
            prev
              ? {
                  ...prev,
                  role:
                    prev.role === 'admin'
                      ? 'admin'
                      : data.role === 'employer'
                      ? 'employer'
                      : data.role === 'creator'
                      ? 'creator'
                      : data.role === 'earner'
                      ? 'earner'
                      : prev.role,
                  business_name: data.business_name !== undefined ? data.business_name : prev.business_name,
                  balance: liveBal,
                  bnb_balance: liveBal,
                  pending_balance: pendingBal,
                  locked_budget_balance: lockedBal,
                  total_balance: Number(data.total_balance ?? liveBal + pendingBal + lockedBal),
                  is_activated: prev.role === 'admin' || Boolean(data.is_activated),
                  country: data.country || prev.country,
                  currency: data.user_currency || prev.currency,
                  liveFx: data.liveFx || prev.liveFx,
                  wallet_address: data.wallet_address || prev.wallet_address,
                  total_deposited: Number(data.total_deposited ?? prev.total_deposited ?? 0),
                  total_withdrawn: Number(data.total_withdrawn ?? prev.total_withdrawn ?? 0),
                  total_earned: Number(data.total_earned ?? prev.total_earned ?? 0),
                  total_fees_paid: Number(data.total_fees_paid ?? prev.total_fees_paid ?? 0),
                }
              : null
          );
          return liveBal;
        }
      }
    } catch {}
    return null;
  }, []);

  useEffect(() => {
    const safetyTimer =
      typeof window !== 'undefined'
        ? window.setTimeout(() => {
            setLoading(false);
          }, 4000)
        : undefined;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      firebaseUserRef.current = user;
      setFirebaseUser(user);

      if (user) {
        await syncUserWithDb(user);
        setLoading(false);
        fetchWalletBalance(user).catch(() => {});
      } else {
        setUserProfile(null);
        setHoldings([]);
        setLoading(false);
      }
    });
    return () => {
      if (safetyTimer) window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [syncUserWithDb, fetchWalletBalance]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let debounceTimer: number | undefined;
    const syncEnvIfChanged = () => {
      const next = detectWeb3Environment();
      setWeb3Env((prev) => {
        if (
          prev.isMobile === next.isMobile &&
          prev.isDAppBrowser === next.isDAppBrowser &&
          prev.activeDAppName === next.activeDAppName &&
          prev.hasAnyInjected === next.hasAnyInjected &&
          JSON.stringify(prev.providers) === JSON.stringify(next.providers)
        ) {
          return prev;
        }
        return next;
      });
    };
    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(syncEnvIfChanged, 120);
    };
    requestEip6963ProvidersOnce(true);
    syncEnvIfChanged();
    const lateTimer = window.setTimeout(syncEnvIfChanged, 400);
    window.addEventListener(WEB3_PROVIDERS_CHANGED_EVENT, scheduleRefresh);
    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      window.clearTimeout(lateTimer);
      window.removeEventListener(WEB3_PROVIDERS_CHANGED_EVENT, scheduleRefresh);
    };
  }, []);

  const refreshWalletTokenBalances = useCallback(
    async (addrOverride?: string): Promise<WalletTokenBalanceItem[]> => {
      const targetAddr = (addrOverride || walletAddressRef.current || '').trim();
      if (!targetAddr || !/^0x[a-fA-F0-9]{40}$/.test(targetAddr)) {
        setWalletTokenBalances([]);
        return [];
      }
      try {
        const url = `/api/tokens/balances?walletAddress=${encodeURIComponent(targetAddr)}&_=${Date.now()}`;
        const res =
          auth.currentUser || firebaseUserRef.current
            ? await authFetch(url, { cache: 'no-store' })
            : await fetchWithTimeout(url, { cache: 'no-store' }, 12000);
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && Array.isArray(data.balances)) {
          setWalletTokenBalances(data.balances);
          if (typeof data.nativeBnb === 'number') {
            setOnChainBnb(data.nativeBnb);
          }
          return data.balances;
        }
      } catch {}
      return [];
    },
    [authFetch]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prov = getActiveWeb3Provider();
    if (!prov?.on) return;

    const handleAccounts = (accounts: string[]) => {
      if (Array.isArray(accounts) && accounts[0]) {
        const nextAddr = accounts[0].toLowerCase();
        setWalletAddress(nextAddr);
        readOnChainBnbBalance(nextAddr, prov).then(setOnChainBnb).catch(() => {});
        refreshWalletTokenBalances(nextAddr).catch(() => {});
      } else {
        setWalletAddress(null);
        setOnChainBnb(0);
        setWalletTokenBalances([]);
      }
    };
    const handleChain = (hex: string) => {
      try {
        setWalletChainId(Number(BigInt(hex || '0x0')));
      } catch {}
    };
    const handleDisconnect = () => {
      setWalletAddress(null);
      setWalletChainId(null);
      setWalletProviderType(null);
      setOnChainBnb(0);
      setWalletTokenBalances([]);
    };

    prov.on('accountsChanged', handleAccounts);
    prov.on('chainChanged', handleChain);
    prov.on('disconnect', handleDisconnect);
    return () => {
      prov.removeListener?.('accountsChanged', handleAccounts);
      prov.removeListener?.('chainChanged', handleChain);
      prov.removeListener?.('disconnect', handleDisconnect);
    };
  }, [providerEpoch, refreshWalletTokenBalances]);

  const refreshOnChainBnb = useCallback(async (): Promise<number> => {
    if (!walletAddress) return 0;
    const val = await readOnChainBnbBalance(walletAddress);
    setOnChainBnb(val);
    return val;
  }, [walletAddress]);

  const switchWalletToBsc = useCallback(async (): Promise<number> => {
    setWalletError(null);
    try {
      const nextChain = await ensureBscMainnetNetwork();
      setWalletChainId(nextChain);
      setSelectedChainId(nextChain);
      return nextChain;
    } catch (err: any) {
      setWalletError(err?.message || 'Could not switch to BNB Smart Chain Mainnet (56).');
      return walletChainId || 0;
    }
  }, [walletChainId, setSelectedChainId]);

  const switchWalletNetwork = useCallback(
    async (targetChainId: number): Promise<number> => {
      setWalletError(null);
      setSelectedChainId(targetChainId);
      const net = getNetworkByChainId(targetChainId);
      if (!net || net.family !== 'evm') return targetChainId;
      if (!walletAddressRef.current) return targetChainId;
      try {
        const nextChain = await switchToNetwork(targetChainId);
        setWalletChainId(nextChain);
        return nextChain;
      } catch (err: any) {
        setWalletError(err?.message || `Could not switch wallet to ${net.name}.`);
        return walletChainId || 0;
      }
    },
    [walletChainId, setSelectedChainId]
  );

  // Silent non-sensitive EVM session restore on reload (stores only provider type & chainId, never keys)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let savedRaw: string | null = null;
    try {
      savedRaw = window.localStorage.getItem('s2x_wallet_session');
    } catch {}
    if (!savedRaw) return;
    const saved = (() => {
      try {
        return JSON.parse(savedRaw);
      } catch {
        return null;
      }
    })();
    if (!saved?.providerType || saved.providerType === 'walletconnect' || saved.providerType === 'solana') return;
    const timer = window.setTimeout(() => {
      connectEvmWallet(saved.providerType, publicConfig.walletConnectProjectId, { silent: true })
        .then((res) => {
          setWalletAddress(res.address);
          setWalletChainId(res.chainId);
          setWalletProviderType(res.providerType);
          setProviderEpoch((e) => e + 1);
          if (res.chainId === BSC_CHAIN_ID) {
            readOnChainBnbBalance(res.address, res.provider).then(setOnChainBnb).catch(() => {});
          }
        })
        .catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, [publicConfig.walletConnectProjectId]);

  const connectWallet = useCallback(
    async (
      mode: WalletProviderMode,
      options?: { eip6963Uuid?: string; targetChainId?: number }
    ): Promise<string | null> => {
      setConnectingWallet(true);
      setWalletError(null);
      try {
        if (mode === 'solana') {
          const sol = await connectSolanaWallet();
          setSolanaWalletAddress(sol.address);
          setSolanaProviderName(sol.providerName);
          setSelectedChainId(SOLANA_MAINNET_CHAIN_ID);
          return sol.address;
        }

        const res = await connectEvmWallet(mode, publicConfig.walletConnectProjectId, {
          eip6963Uuid: options?.eip6963Uuid,
          targetChainId: options?.targetChainId,
        });
        setWalletAddress(res.address);
        setWalletChainId(res.chainId);
        setWalletProviderType(res.providerType);
        setWalletVerified(false);
        setProviderEpoch((e) => e + 1);
        if (getNetworkByChainId(res.chainId)) {
          setSelectedChainId(res.chainId);
        }
        try {
          window.localStorage.setItem(
            's2x_wallet_session',
            JSON.stringify({ providerType: res.providerType, chainId: res.chainId })
          );
        } catch {}

        const payload = JSON.stringify({
          walletAddress: res.address,
          chainId: res.chainId,
          provider: res.providerType,
        });
        const isLoggedIn = Boolean(auth.currentUser || firebaseUserRef.current);

        // Fire balance & backend registration with strict timeouts so button state never hangs
        const [chainBal, apiData] = await Promise.all([
          res.chainId === BSC_CHAIN_ID
            ? readOnChainBnbBalance(res.address, res.provider).catch(() => 0)
            : Promise.resolve(0),
          (isLoggedIn
            ? authFetch('/api/wallet/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload,
              })
            : fetchWithTimeout(
                '/api/wallet/connect',
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: payload,
                },
                8000
              )
          )
            .then((r) => r.json().catch(() => null))
            .catch(() => null),
        ]);

        if (res.chainId === BSC_CHAIN_ID) {
          setOnChainBnb(
            apiData?.success && typeof apiData.onChainBnbBalance === 'number'
              ? apiData.onChainBnbBalance
              : chainBal
          );
          refreshWalletTokenBalances(res.address).catch(() => {});
        }
        if (isLoggedIn) {
          fetchWalletBalance().catch(() => {});
        }
        return res.address;
      } catch (err: any) {
        setWalletError(err?.message || 'Wallet connection failed.');
        return null;
      } finally {
        setConnectingWallet(false);
      }
    },
    [publicConfig.walletConnectProjectId, authFetch, fetchWalletBalance, refreshWalletTokenBalances, setSelectedChainId]
  );

  const verifyWalletOwnership = useCallback(async (): Promise<{ success: boolean; error?: string }> => {
    if (!walletAddress) return { success: false, error: 'Connect an EVM wallet first.' };
    setVerifyingWallet(true);
    setWalletError(null);
    try {
      const signed = await signWalletOwnershipMessage(walletAddress, walletChainId || selectedChainId);
      const isLoggedIn = Boolean(auth.currentUser || firebaseUserRef.current);
      const body = JSON.stringify({
        walletAddress,
        chainId: walletChainId || selectedChainId,
        provider: walletProviderType || 'evm',
        message: signed.message,
        signature: signed.signature,
      });
      const res = isLoggedIn
        ? await authFetch('/api/multichain/wallet/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          })
        : await fetchWithTimeout(
            '/api/multichain/wallet/verify',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body,
            },
            10000
          );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        const msg = data?.error || 'Signature verification failed.';
        setWalletError(msg);
        return { success: false, error: msg };
      }
      setWalletVerified(true);
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || 'Signature verification cancelled.';
      setWalletError(msg);
      return { success: false, error: msg };
    } finally {
      setVerifyingWallet(false);
    }
  }, [walletAddress, walletChainId, selectedChainId, walletProviderType, authFetch]);

  const disconnectWallet = useCallback(async () => {
    const activeAddr = walletAddress;
    if (activeAddr) {
      const payload = JSON.stringify({ walletAddress: activeAddr });
      if (auth.currentUser || firebaseUserRef.current) {
        await authFetch('/api/wallet/disconnect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        }).catch(() => {});
      } else {
        await fetchWithTimeout(
          '/api/wallet/disconnect',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          },
          6000
        ).catch(() => {});
      }
    }
    await disconnectActiveWeb3Wallet();
    await disconnectSolanaWallet();
    try {
      window.localStorage.removeItem('s2x_wallet_session');
    } catch {}
    setWalletAddress(null);
    setWalletChainId(null);
    setWalletProviderType(null);
    setSolanaWalletAddress(null);
    setSolanaProviderName(null);
    setWalletVerified(false);
    setOnChainBnb(0);
    setWalletTokenBalances([]);
    setWalletError(null);
    setProviderEpoch((e) => e + 1);
  }, [walletAddress, authFetch]);

  const registerWithEmail = async (
    email: string,
    pass: string,
    fullName: string,
    phone: string = '',
    options?: {
      country?: string;
      currency?: string;
      referralCode?: string;
      role?: 'earner' | 'employer' | 'creator';
      businessName?: string;
      location?: UserLocationPayload | null;
    }
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      if (fullName) {
        await updateProfile(cred.user, { displayName: fullName }).catch(() => {});
      }
      let verificationSent = false;
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch {}

      const profile = await syncUserWithDb(cred.user, {
        name: fullName,
        phone,
        country: options?.country,
        currency: options?.currency,
        referralCode: options?.referralCode,
        role: options?.role || 'earner',
        businessName: options?.businessName,
        location: options?.location,
      });
      await fetchWalletBalance();
      return {
        success: true,
        isAdmin: profile.role === 'admin',
        isActivated: profile.role === 'admin' || profile.is_activated,
        role: profile.role,
        emailVerificationSent: verificationSent,
      };
    } catch (err: any) {
      let msg = 'Could not create account. Please try again.';
      if (err?.code === 'auth/email-already-in-use') msg = 'This email is already registered. Sign in instead.';
      else if (err?.code === 'auth/weak-password') msg = 'Password must be at least 6 characters.';
      else if (err?.code === 'auth/invalid-email') msg = 'Enter a valid email address.';
      else if (err?.code === 'auth/network-request-failed') msg = 'Could not connect to SIMPLE 2X.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  const loginWithEmail = async (
    email: string,
    pass: string,
    rememberMe: boolean = true
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    try {
      await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence).catch(() => {});
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      const profile = await syncUserWithDb(cred.user);
      await fetchWalletBalance();
      return {
        success: true,
        isAdmin: profile.role === 'admin',
        isActivated: profile.role === 'admin' || profile.is_activated,
        role: profile.role,
      };
    } catch (err: any) {
      let msg = 'Invalid email or password.';
      if (err?.code === 'auth/too-many-requests') msg = 'Too many attempts. Try again shortly.';
      else if (err?.code === 'auth/network-request-failed') msg = 'Could not connect to SIMPLE 2X.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  const loginWithIdentifier = async (
    identifier: string,
    pass: string,
    rememberMe: boolean = true
  ): Promise<AuthActionResult> => {
    const clean = identifier.trim();
    if (!clean || !pass) {
      return { success: false, error: 'Enter your email or phone number and password.' };
    }
    if (clean.includes('@')) {
      return loginWithEmail(clean, pass, rememberMe);
    }

    setAuthError(null);
    try {
      const res = await fetchWithTimeout(
        '/api/auth/resolve-identifier',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: clean, password: pass }),
        },
        10000
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.email) {
        const msg = data?.error || 'Invalid phone number or password.';
        setAuthError(msg);
        return { success: false, error: msg };
      }
      return loginWithEmail(data.email, pass, rememberMe);
    } catch {
      const msg = 'Could not sign in with phone number.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  const loginWithGoogle = async (options?: {
    role?: 'earner' | 'employer' | 'creator';
    businessName?: string;
    country?: string;
    currency?: string;
    location?: UserLocationPayload | null;
  }): Promise<AuthActionResult> => {
    setAuthError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      const profile = await syncUserWithDb(res.user, {
        role: options?.role,
        businessName: options?.businessName,
        country: options?.country,
        currency: options?.currency,
        location: options?.location,
      });
      await fetchWalletBalance();
      return {
        success: true,
        isAdmin: profile.role === 'admin',
        isActivated: profile.role === 'admin' || profile.is_activated,
        role: profile.role,
      };
    } catch (err: any) {
      let msg = 'Could not sign in with Google.';
      if (err?.code === 'auth/popup-closed-by-user') msg = 'Sign-in popup was closed.';
      else if (err?.code === 'auth/popup-blocked') msg = 'Popup blocked by browser. Allow popups and retry.';
      setAuthError(msg);
      return { success: false, error: msg };
    }
  };

  const resendVerificationEmail = async () => {
    const active = auth.currentUser || firebaseUser;
    if (!active) return { success: false, message: 'Sign in first to verify your email.' };
    try {
      await sendEmailVerification(active);
      return { success: true, message: `Verification email sent to ${active.email}.` };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Could not send verification email.' };
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email);
      return { success: true, message: 'Password reset link sent to your email address.' };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Unable to send password reset email.' };
    }
  };

  const logout = async () => {
    await signOut(auth).catch(() => {});
    await disconnectWallet();
    setFirebaseUser(null);
    setUserProfile(null);
    setHoldings([]);
    navigate('/login');
  };

  const refreshUser = useCallback(async () => {
    const active = auth.currentUser || firebaseUser;
    if (!active) return null;
    const p = await syncUserWithDb(active);
    await fetchWalletBalance();
    return p;
  }, [firebaseUser, syncUserWithDb, fetchWalletBalance]);

  const saveAvatarUrl = async (avatarUrl: string) => {
    try {
      const res = await authFetch('/api/users/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ avatar_url: avatarUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setUserProfile((prev) => (prev ? { ...prev, avatar_url: avatarUrl } : null));
        return { success: true };
      }
      return { success: false, error: data?.error || 'Could not save avatar.' };
    } catch {
      return { success: false, error: 'Failed to save avatar.' };
    }
  };

  const fetchWalletTransactions = useCallback(async (): Promise<WalletTransactionRecord[]> => {
    const active = auth.currentUser || firebaseUser;
    if (!active) return [];
    try {
      const res = await authFetch(`/api/wallet/transactions?_=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success && Array.isArray(data.transactions)) {
        return data.transactions;
      }
    } catch {}
    return [];
  }, [firebaseUser, authFetch]);

  const recordPendingDeposit = async (txHash: string, amountBnb: number, fromAddress?: string) => {
    try {
      const res = await authFetch('/api/wallet/deposit/pending', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          txHash,
          amountBnb,
          fromAddress: fromAddress || walletAddress || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        return { success: true, deposit: data.deposit };
      }
      return { success: false, error: data?.error || 'Could not record pending deposit.' };
    } catch {
      return { success: false, error: 'Failed to record pending deposit.' };
    }
  };

  const verifyBnbDeposit = async (txHash: string, expectedAmountBnb?: number) => {
    try {
      const res = await authFetch('/api/wallet/deposit/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          txHash,
          expectedAmountBnb: expectedAmountBnb && expectedAmountBnb > 0 ? expectedAmountBnb : undefined,
          fromAddress: walletAddress || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        await fetchWalletBalance();
        await refreshOnChainBnb();
        return {
          success: true,
          depositStatus: data.depositStatus || 'Successful',
          deposit: data.deposit,
          balance: data.balance,
        };
      }
      return {
        success: false,
        pending: Boolean(data?.pending),
        failed: Boolean(data?.failed),
        depositStatus: data?.depositStatus || (data?.pending ? 'Pending' : 'Failed'),
        deposit: data?.deposit,
        error: data?.error || 'Deposit verification failed.',
      };
    } catch {
      return { success: false, error: 'Failed to verify BNB deposit.' };
    }
  };

  const submitWithdrawal = async (amount: number, destinationAddress: string) => {
    try {
      const res = await authFetch('/api/wallet/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, destinationAddress }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        await fetchWalletBalance();
        return { success: true, withdrawal: data.withdrawal, balance: data.balance };
      }
      return { success: false, error: data?.error || 'Withdrawal request failed.' };
    } catch {
      return { success: false, error: 'Failed to submit withdrawal request.' };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userProfile,
        publicConfig,
        holdings,
        isAdmin,
        isActivated,
        loading,
        authError,
        currentRoute,
        navigate,
        getAuthHeaders,
        authFetch,
        refreshPublicConfig,
        loginWithEmail,
        loginWithIdentifier,
        registerWithEmail,
        loginWithGoogle,
        resendVerificationEmail,
        resetPassword,
        logout,
        refreshUser,
        saveAvatarUrl,
        fetchWalletBalance,
        fetchWalletTransactions,
        recordPendingDeposit,
        verifyBnbDeposit,
        submitWithdrawal,
        walletAddress,
        walletChainId,
        walletProviderType,
        selectedChainId,
        setSelectedChainId,
        solanaWalletAddress,
        solanaProviderName,
        walletVerified,
        verifyingWallet,
        onChainBnb,
        walletTokenBalances,
        web3Env,
        connectingWallet,
        walletError,
        connectWallet,
        disconnectWallet,
        verifyWalletOwnership,
        refreshOnChainBnb,
        refreshWalletTokenBalances,
        switchWalletToBsc,
        switchWalletNetwork,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
