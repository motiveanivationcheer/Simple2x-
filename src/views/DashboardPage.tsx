import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Coins,
  TrendingUp,
  ShieldCheck,
  ShieldAlert,
  Briefcase,
  PlusCircle,
  ExternalLink,
  Plus,
  Video,
  MessageSquarePlus,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { CommunitySection } from '../components/CommunityLinks';
import { useAuth } from '../context/AuthContext';
import type { TokenMarketItem, WalletTransactionRecord } from '../types';
import { formatBnb, formatUsd, formatFiat, formatCompactUsd, formatTokenQty, shortAddress, formatReceiptDate } from '../utils/format';

const DashboardInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    isActivated,
    holdings,
    walletAddress,
    onChainBnb,
    connectingWallet,
    walletError,
    connectWallet,
    fetchWalletTransactions,
    authFetch,
  } = useAuth();

  const [tokens, setTokens] = useState<TokenMarketItem[]>([]);
  const [recentTx, setRecentTx] = useState<WalletTransactionRecord[]>([]);
  const [bnbUsd, setBnbUsd] = useState<number>(publicConfig.bnbUsd || 615);
  const [loadingMarkets, setLoadingMarkets] = useState<boolean>(true);

  const loadDashboardData = useCallback(async () => {
    try {
      const tokRes = await authFetch(`/api/tokens?_=${Date.now()}`, { cache: 'no-store' });
      const tokData = await tokRes.json().catch(() => null);
      if (tokData?.success) {
        setTokens(tokData.tokens || []);
        if (tokData.bnbUsd) setBnbUsd(Number(tokData.bnbUsd));
      }
      if (firebaseUser) {
        const txList = await fetchWalletTransactions();
        setRecentTx(txList.slice(0, 6));
      } else {
        setRecentTx([]);
      }
    } catch {
      // Render available cached state if markets fetch fails
    } finally {
      setLoadingMarkets(false);
    }
  }, [authFetch, firebaseUser, fetchWalletTransactions]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const ledgerBnb = userProfile?.bnb_balance ?? userProfile?.balance ?? 0;

  const holdingsValueUsd = useMemo(() => {
    return holdings.reduce((sum, h) => {
      const match = tokens.find(
        (t) =>
          t.id === h.token_id ||
          t.contract_address.toLowerCase() === String(h.contract_address || '').toLowerCase()
      );
      if (match && match.price_usd > 0) {
        return sum + Number(h.balance || 0) * match.price_usd;
      }
      return sum + Number(h.total_cost_bnb || 0) * bnbUsd;
    }, 0);
  }, [holdings, tokens, bnbUsd]);

  const topMarkets = useMemo(() => {
    return [...tokens]
      .sort((a, b) => Number(b.is_verified) - Number(a.is_verified) || b.volume_24h_usd - a.volume_24h_usd)
      .slice(0, 6);
  }, [tokens]);

  return (
    <div className="space-y-8">
      {/* Editorial Dark Trading Terminal Hero */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#0D1424]">
        <img
          src="/images/intercooler-hero.jpg"
          alt="SIMPLE 2X BNB Smart Chain Trading Desk"
          className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-center opacity-40"
        />
        <div className="pointer-events-none select-none absolute inset-0 bg-gradient-to-r from-[#070B14] via-[#070B14]/88 to-[#070B14]/45" />
        <div className="relative z-10 p-6 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="max-w-2xl min-w-0 space-y-4">
            <p className="text-xs font-mono uppercase tracking-[0.18em] text-[#FDE68A]">
              BNB Smart Chain Mainnet · Chain ID {publicConfig.chainId}
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white [text-wrap:balance]">
              SIMPLE 2X
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Institutional BEP-20 execution desk, verified on-chain BNB wallet custody, and Solidity 0.8.39 token
              deployment — all anchored to BNB Smart Chain Mainnet.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              {userProfile?.role === 'employer' ? (
                <a
                  href="/employer/dashboard"
                  className="px-5 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Open Employer Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              ) : (
                <a
                  href="/earner/dashboard"
                  className="px-5 py-3 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <Briefcase className="w-4 h-4" />
                  <span>Open Earner Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              )}
              {!firebaseUser && (
                <a
                  href="/signup"
                  className="px-5 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Become Earner / Employer</span>
                </a>
              )}
              <a
                href="/marketplace?action=buy-bnb"
                className="px-5 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors"
              >
                <Wallet className="w-4 h-4" />
                <span>Buy BNB</span>
              </a>
              <a
                href="/marketplace"
                className="px-5 py-3 rounded-lg bg-[#070B14]/80 hover:bg-[#111A2E] border border-slate-700 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <TrendingUp className="w-4 h-4 text-[#FDE68A]" />
                <span>Marketplace</span>
              </a>
              <a
                href="/create-coin"
                className="px-5 py-3 rounded-lg bg-[#070B14]/80 hover:bg-[#111A2E] border border-slate-700 text-slate-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4 text-[#FDE68A]" />
                <span>Create Coin</span>
              </a>
            </div>
          </div>

          <div className="bg-[#070B14]/85 backdrop-blur-md border border-slate-800 rounded-xl p-5 w-full lg:w-auto lg:min-w-[260px] min-w-0 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Live Gas Estimate</span>
              <span className="font-mono tabular-nums text-emerald-400">
                {publicConfig.gasEstimate.gasPriceGwei} Gwei
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Wallet Connection</span>
              <span className="font-mono text-slate-200">
                {walletAddress ? shortAddress(walletAddress) : 'Disconnected'}
              </span>
            </div>
            {!walletAddress ? (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('metamask')}
                    className="py-2 px-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-[11px] font-bold"
                  >
                    {connectingWallet ? '...' : 'MetaMask'}
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('trustwallet')}
                    className="py-2 px-2 rounded-lg bg-[#0500FF]/20 hover:bg-[#0500FF]/30 border border-[#38BDF8]/40 disabled:opacity-60 text-[#38BDF8] text-[11px] font-bold"
                  >
                    Trust Wallet
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('walletconnect')}
                    className="py-2 px-2 rounded-lg bg-[#111A2E] hover:bg-slate-800 disabled:opacity-60 border border-slate-700 text-white text-[11px] font-semibold"
                  >
                    {connectingWallet ? '...' : 'WalletConnect'}
                  </button>
                </div>
                {walletError && (
                  <p className="text-[11px] leading-snug text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-2">
                    {walletError}
                  </p>
                )}
              </div>
            ) : (
              <div className="pt-1 text-[11px] font-mono text-emerald-400 flex items-center justify-between">
                <span>BSC Mainnet · Chain {publicConfig.chainId}</span>
                <a
                  href={`${publicConfig.explorerUrl}/address/${walletAddress}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                >
                  BscScan <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>
        </div>
      </section>

      {firebaseUser && !isActivated && (
        <section className="p-5 rounded-xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-white">
                Complete NGN 5,000 {userProfile?.role === 'employer' ? 'Employer' : 'Earner'} Activation
              </h2>
              <p className="text-xs text-amber-100/90 mt-0.5">
                Activate your {userProfile?.role === 'employer' ? 'Employer campaign desk' : 'Earner task account'} in your local currency ({userProfile?.currency || 'NGN'}) via BNB Smart Chain.
              </p>
            </div>
          </div>
          <a
            href="/activate-account"
            className="px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold whitespace-nowrap self-start sm:self-auto"
          >
            Activate Account
          </a>
        </section>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Available BNB Balance</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#FDE68A]">
            {firebaseUser ? formatBnb(ledgerBnb) : '—'}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            {firebaseUser
              ? `${formatUsd(ledgerBnb * bnbUsd)} · ${formatFiat(
                  ledgerBnb * (userProfile?.liveFx?.bnbNgn || bnbUsd * 1550) * (userProfile?.liveFx?.ngnToUserRate || 1),
                  userProfile?.currency || 'NGN'
                )}`
              : 'Sign in to view custody ledger'}
          </p>
        </div>

        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Pending / Escrowed BNB</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-white">
            {firebaseUser
              ? formatBnb((userProfile?.pending_balance || 0) + (userProfile?.locked_budget_balance || 0))
              : walletAddress
              ? formatBnb(onChainBnb)
              : '0.0000 BNB'}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            {firebaseUser
              ? `Pending ${formatBnb(userProfile?.pending_balance || 0, 4)} · Escrow ${formatBnb(
                  userProfile?.locked_budget_balance || 0,
                  4
                )}`
              : 'Connect MetaMask or WalletConnect'}
          </p>
        </div>

        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Total Task &amp; Trade Earnings</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#38BDF8]">
            {firebaseUser ? formatBnb(userProfile?.total_earned || 0) : `${holdings.length} Assets`}
          </p>
          <p className="text-xs font-mono tabular-nums text-slate-400">
            Holdings Value {formatUsd(holdingsValueUsd)}
          </p>
        </div>

        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-1">
          <p className="text-xs text-slate-400">Live BNB / USD</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
            {publicConfig.priceSource === 'unavailable' || bnbUsd <= 0 ? 'Unavailable' : formatUsd(bnbUsd)}
          </p>
          <p className="text-xs text-slate-400">
            {publicConfig.priceSource === 'live'
              ? 'Live market feed'
              : publicConfig.priceSource === 'unavailable'
              ? 'Market feed temporarily unavailable'
              : 'Cached market feed'}{' '}
            · {tokens.length} Markets
          </p>
        </div>
      </section>

      {/* Earner & Employer Workspaces */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <a
          href="/earner/dashboard"
          className="bg-[#0D1424] border border-slate-800 hover:border-[#D4AF37]/60 rounded-xl p-5 flex items-center justify-between gap-4 transition-colors group"
        >
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-[#FDE68A]">Earner Account Portal</p>
            <h3 className="text-base font-bold text-white group-hover:text-[#FDE68A]">
              Complete Funded Tasks &amp; Receive 100% of Allocated Reward
            </h3>
            <p className="text-xs text-slate-400">
              Upload screenshot evidence, track pending approvals, and withdraw earnings on BNB Smart Chain.
            </p>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-[#FDE68A] shrink-0" />
        </a>
        <a
          href="/employer/dashboard"
          className="bg-[#0D1424] border border-slate-800 hover:border-[#2563EB]/60 rounded-xl p-5 flex items-center justify-between gap-4 transition-colors group"
        >
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-[#38BDF8]">Employer Campaign Portal</p>
            <h3 className="text-base font-bold text-white group-hover:text-[#38BDF8]">
              Publish Campaigns · 70% Task Escrow, 30% Platform Fee
            </h3>
            <p className="text-xs text-slate-400">
              Fund task budgets once, hire multiple workers, review submitted evidence, and approve payouts.
            </p>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-[#38BDF8] shrink-0" />
        </a>
      </section>

      {/* Adult Video Marketplace & Support Enquiries */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#0D1424] border border-[#D4AF37]/35 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-[#FDE68A] flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5" />
              <span>18+ Verified Media Marketplace</span>
            </p>
            <h3 className="text-base font-bold text-white">I LOVE SEXXX (18+)</h3>
            <p className="text-xs text-slate-400">
              Consent-verified, privately streamed 18+ video marketplace (default NGN 10,000 + live FX).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/i-love-sexxx"
              className="px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold whitespace-nowrap"
            >
              Browse (18+)
            </a>
            <a
              href="/video-seller"
              className="px-3.5 py-2 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold whitespace-nowrap"
            >
              Seller Portal
            </a>
          </div>
        </div>

        <a
          href="/request-for-enquiries"
          className="bg-[#0D1424] border border-slate-800 hover:border-[#2563EB]/60 rounded-xl p-5 flex items-center justify-between gap-4 transition-colors group"
        >
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-[#38BDF8] flex items-center gap-1.5">
              <MessageSquarePlus className="w-3.5 h-3.5" />
              <span>Ticket &amp; Attachment Support</span>
            </p>
            <h3 className="text-base font-bold text-white group-hover:text-[#38BDF8]">
              REQUEST FOR ENQUIRIES
            </h3>
            <p className="text-xs text-slate-400">
              Submit payment, task, activation, withdrawal, or marketplace enquiries and track live status updates.
            </p>
          </div>
          <ArrowRight className="w-5 h-5 text-slate-400 group-hover:text-[#38BDF8] shrink-0" />
        </a>
      </section>

      {/* Verified BEP-20 Markets Preview */}
      <section className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-white">Verified BEP-20 Markets</h2>
            <p className="text-xs text-slate-400">PancakeSwap V2 &amp; internal liquidity execution on BSC Mainnet</p>
          </div>
          <a
            href="/marketplace"
            className="text-xs font-semibold text-[#FDE68A] hover:underline inline-flex items-center gap-1"
          >
            <span>View All Markets</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-semibold text-slate-400">
                <th className="py-3 px-4">Token</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Price (USD)</th>
                <th className="py-3 px-4 text-right">Price (BNB)</th>
                <th className="py-3 px-4 text-right">24h Change</th>
                <th className="py-3 px-4 text-right">24h Volume</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {loadingMarkets ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading BSC Mainnet markets...
                  </td>
                </tr>
              ) : topMarkets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No tokens listed yet.
                  </td>
                </tr>
              ) : (
                topMarkets.map((tok) => {
                  const up = Number(tok.change_24h || 0) >= 0;
                  return (
                    <tr key={tok.id} className="hover:bg-[#111A2E]/60">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          {tok.logo_url ? (
                            <img
                              src={tok.logo_url}
                              alt={tok.symbol}
                              className="w-7 h-7 rounded-full object-cover border border-slate-700"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-[#111A2E] border border-slate-700 flex items-center justify-center text-[10px] font-bold text-[#FDE68A]">
                              {tok.symbol.slice(0, 3)}
                            </div>
                          )}
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-white">{tok.symbol}</span>
                              {tok.is_verified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                            </div>
                            <p className="text-[11px] text-slate-400">{tok.name}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-300">{tok.category}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white">
                        {formatUsd(tok.price_usd)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatBnb(tok.price_bnb, 6)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        <span
                          className={`inline-flex items-center gap-0.5 font-semibold ${
                            up ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {up ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                          {up ? '+' : ''}
                          {Number(tok.change_24h || 0).toFixed(2)}%
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300">
                        {formatCompactUsd(tok.volume_24h_usd)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <a
                          href="/marketplace"
                          className="inline-flex px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold"
                        >
                          Trade
                        </a>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Holdings & Recent Ledger Snapshot */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Coins className="w-4 h-4 text-[#FDE68A]" />
              <span>Portfolio Holdings</span>
            </h2>
            <a href="/wallet" className="text-xs font-semibold text-[#38BDF8] hover:underline">
              Manage Wallet
            </a>
          </div>
          {!firebaseUser ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-xs text-slate-400">Sign in to track your BEP-20 positions and custody balance.</p>
              <a
                href="/login"
                className="inline-flex px-4 py-2 rounded-lg bg-[#D4AF37] text-[#070B14] text-xs font-bold"
              >
                Sign In
              </a>
            </div>
          ) : holdings.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-slate-400">No BEP-20 positions held yet.</p>
              <a href="/marketplace" className="text-xs font-semibold text-[#FDE68A] hover:underline">
                Explore verified tokens on Marketplace
              </a>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {holdings.slice(0, 5).map((h) => (
                <div key={h.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold text-white">{h.symbol}</p>
                    <p className="font-mono text-[11px] text-slate-400">{shortAddress(h.contract_address)}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono tabular-nums font-bold text-[#FDE68A]">{formatTokenQty(h.balance)}</p>
                    <p className="font-mono tabular-nums text-[11px] text-slate-400">
                      Basis {formatBnb(h.total_cost_bnb)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Recent Wallet Ledger</h2>
            <a href="/wallet" className="text-xs font-semibold text-[#38BDF8] hover:underline">
              Full History
            </a>
          </div>
          {!firebaseUser ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Sign in to inspect your deposits, swaps, and withdrawal requests.
            </p>
          ) : recentTx.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No ledger entries recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {recentTx.map((tx) => (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{tx.description}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatReceiptDate(tx.created_at)} · <span className="capitalize">{tx.status}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums font-bold text-[#FDE68A]">{formatBnb(tx.net_amount)}</p>
                    <p className="font-mono text-[10px] text-slate-400">Fee {formatBnb(tx.platform_fee)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Official Community Invitation Section */}
      <CommunitySection />
    </div>
  );
};

export const DashboardPage: React.FC = () => (
  <AppShell activePath="/dashboard">
    <DashboardInner />
  </AppShell>
);
