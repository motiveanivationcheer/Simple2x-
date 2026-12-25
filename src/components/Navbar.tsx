import React, { useState, useEffect } from 'react';
import { Wallet, LogOut, Menu, X, ExternalLink, Shield, AlertCircle, CheckCircle2, Sparkles, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { shortAddress, formatBnb } from '../utils/format';
import { formatWalletProviderName } from '../utils/web3Wallet';
import { MULTICHAIN_NETWORKS, getNetworkByChainId } from '../lib/chains';

interface NavbarProps {
  activePath?: string;
}

export const Navbar: React.FC<NavbarProps> = ({ activePath }) => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    isAdmin,
    isActivated,
    walletAddress,
    walletChainId,
    walletProviderType,
    selectedChainId,
    solanaWalletAddress,
    solanaProviderName,
    walletVerified,
    verifyingWallet,
    onChainBnb,
    web3Env,
    connectingWallet,
    walletError,
    connectWallet,
    disconnectWallet,
    verifyWalletOwnership,
    switchWalletNetwork,
    logout,
    currentRoute,
  } = useAuth();

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!walletModalOpen && !mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWalletModalOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [walletModalOpen, mobileMenuOpen]);

  const active = (activePath || currentRoute || '/').toLowerCase();
  const role = isAdmin ? 'admin' : userProfile?.role || 'earner';
  const isNavActive = (path: string) => {
    if (path === '/') return active === '/' || active === '/dashboard';
    if (path === '/earner/dashboard') return active.startsWith('/earner/dashboard') || active.startsWith('/worker-dashboard');
    if (path === '/employer/dashboard') return active.startsWith('/employer/dashboard') || active.startsWith('/creator-dashboard');
    if (path === '/admin/dashboard') return active.startsWith('/admin');
    return active.startsWith(path);
  };

  const activeNetwork = getNetworkByChainId(walletChainId || selectedChainId) || MULTICHAIN_NETWORKS[1];

  const navLinks = isAdmin
    ? [
        { href: '/admin/dashboard', label: 'Admin' },
        { href: '/trade', label: 'Trade' },
        { href: '/marketplace', label: 'Marketplace' },
        { href: '/wallet', label: 'Wallet' },
      ]
    : firebaseUser && role === 'employer'
    ? [
        { href: '/dashboard', label: 'Overview' },
        { href: '/trade', label: 'Trade' },
        { href: '/employer/dashboard', label: 'Employer Desk' },
        { href: '/marketplace', label: 'Marketplace' },
        { href: '/wallet', label: 'Wallet' },
      ]
    : firebaseUser && role === 'creator'
    ? [
        { href: '/dashboard', label: 'Overview' },
        { href: '/trade', label: 'Trade' },
        { href: '/create-coin', label: 'Coin Studio' },
        { href: '/marketplace', label: 'Marketplace' },
        { href: '/wallet', label: 'Wallet' },
      ]
    : firebaseUser && role === 'earner'
    ? [
        { href: '/dashboard', label: 'Overview' },
        { href: '/trade', label: 'Trade' },
        { href: '/earner/dashboard', label: 'Earner Desk' },
        { href: '/marketplace', label: 'Marketplace' },
        { href: '/wallet', label: 'Wallet' },
      ]
    : [
        { href: '/dashboard', label: 'Overview' },
        { href: '/trade', label: 'Trade' },
        { href: '/marketplace', label: 'Marketplace' },
        { href: '/earner/dashboard', label: 'Tasks' },
        { href: '/wallet', label: 'Wallet' },
      ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#070B14]/95 backdrop-blur-md">
        <div className="max-w-[1320px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          {/* Zone 1: Brand Title */}
          <a
            href="/"
            className="flex items-center gap-2 sm:gap-3 whitespace-nowrap shrink-0 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] rounded-md"
          >
            <img
              src="/images/intercooler-emblem.jpg"
              alt="SIMPLE 2X"
              referrerPolicy="no-referrer"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-[#D4AF37]/40 shrink-0"
            />
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-white group-hover:text-[#FDE68A] transition-colors">
              SIMPLE 2X
            </span>
          </a>

          {/* Zone 2: Single-line Navigation Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isNavActive(item.href)
                    ? 'text-[#FDE68A] border-[#D4AF37] font-semibold'
                    : 'text-slate-300 border-transparent hover:text-white hover:border-slate-600'
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: Direct Web3 Wallet & Account Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setWalletModalOpen(true)}
              className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 sm:gap-2 transition-colors border ${
                walletAddress || solanaWalletAddress
                  ? 'bg-[#0D1424] border-[#D4AF37]/50 text-[#FDE68A] hover:border-[#D4AF37]'
                  : 'bg-[#2563EB] border-[#2563EB] text-white hover:bg-[#1D4ED8]'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span>
                {walletAddress
                  ? `${activeNetwork.shortName} · ${shortAddress(walletAddress)}`
                  : solanaWalletAddress
                  ? `SOL · ${shortAddress(solanaWalletAddress)}`
                  : 'Connect Wallet'}
              </span>
            </button>

            {!firebaseUser && (
              <a
                href="/login"
                className="whitespace-nowrap shrink-0 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-[11px] sm:text-xs font-semibold bg-[#D4AF37] text-[#070B14] hover:bg-[#EAB308] transition-colors"
              >
                Sign In
              </a>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-800 bg-[#0A101E] px-4 py-3 space-y-1 max-h-[calc(100dvh-4rem)] overflow-y-auto overscroll-contain">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`block px-3 py-2.5 rounded-lg text-sm font-medium ${
                  isNavActive(item.href)
                    ? 'bg-[#111A2E] text-[#FDE68A]'
                    : 'text-slate-300 hover:bg-[#111A2E]/60 hover:text-white'
                }`}
              >
                {item.label}
              </a>
            ))}
            <a
              href="/create-coin"
              className="block px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-[#111A2E]/60 hover:text-white"
            >
              Coin Studio
            </a>
            <a
              href="/i-love-sexxx"
              className="block px-3 py-2.5 rounded-lg text-sm font-medium text-[#FDE68A] hover:bg-[#111A2E]/60"
            >
              I LOVE SEXXX (18+)
            </a>
            <a
              href="/request-for-enquiries"
              className="block px-3 py-2.5 rounded-lg text-sm font-medium text-[#38BDF8] hover:bg-[#111A2E]/60"
            >
              Request for Enquiries
            </a>
            <a
              href="/support"
              className="block px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-[#111A2E]/60 hover:text-white"
            >
              Contact &amp; Support
            </a>
            {firebaseUser && !isActivated && (
              <a
                href="/activate-account"
                className="block px-3 py-2.5 rounded-lg text-sm font-semibold text-[#FDE68A] hover:bg-[#111A2E]"
              >
                Activate Account (NGN 5,000)
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setWalletModalOpen(true);
              }}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-[#FDE68A] hover:bg-[#111A2E]"
            >
              {walletAddress ? `Web3 Wallet (${shortAddress(walletAddress)})` : 'Connect Web3 Wallet (BSC)'}
            </button>
            {firebaseUser ? (
              <button
                type="button"
                onClick={logout}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-rose-400 hover:bg-[#111A2E]"
              >
                Sign Out ({userProfile?.email})
              </button>
            ) : (
              <a
                href="/signup"
                className="block px-3 py-2.5 rounded-lg text-sm font-medium text-[#38BDF8] hover:bg-[#111A2E]"
              >
                Create Account
              </a>
            )}
          </div>
        )}
      </header>

      {/* Wallet & Account Modal */}
      {walletModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setWalletModalOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5 animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white">Multichain Wallet &amp; Account</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {activeNetwork.name} · {activeNetwork.tokenStandard}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {firebaseUser && (
              <div className="py-3 border-y border-slate-800/80 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white truncate">
                    {userProfile?.name || 'Account Holder'}
                  </p>
                  <p className="text-xs text-slate-400 truncate">{userProfile?.email}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {role === 'admin'
                      ? 'Admin / Developer'
                      : role === 'employer'
                      ? 'Employer Account'
                      : role === 'creator'
                      ? 'Creator Account'
                      : 'Earner Account'}{' '}
                    · {userProfile?.country || 'NG'} · {userProfile?.currency || 'NGN'} ·{' '}
                    <span className={isActivated ? 'text-emerald-400 font-semibold' : 'text-amber-300 font-semibold'}>
                      {isActivated ? 'Activated' : 'Activation Required'}
                    </span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs text-slate-400">Available BNB</p>
                  <p className="text-sm font-bold font-mono tabular-nums text-[#FDE68A]">
                    {formatBnb(userProfile?.bnb_balance ?? userProfile?.balance ?? 0)}
                  </p>
                </div>
              </div>
            )}

            {walletAddress || solanaWalletAddress ? (
              <div className="space-y-3">
                {walletAddress && (
                  <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Connected via {formatWalletProviderName(walletProviderType)}</span>
                      <span className="text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {activeNetwork.shortName} ({walletChainId || selectedChainId})
                      </span>
                    </div>
                    <p className="font-mono text-xs text-slate-200 break-all">{walletAddress}</p>
                    {walletChainId === 56 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs text-slate-400">On-Chain BNB Balance</span>
                        <span className="font-mono tabular-nums text-sm font-bold text-white">
                          {formatBnb(onChainBnb)}
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-800/80">
                      <p className="text-[11px] text-slate-400 mb-2">Switch EVM Network</p>
                      <div className="flex flex-wrap gap-1.5">
                        {MULTICHAIN_NETWORKS.filter((n) => n.family === 'evm').map((net) => (
                          <button
                            key={net.id}
                            type="button"
                            onClick={() => switchWalletNetwork(net.chainId)}
                            className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                              walletChainId === net.chainId
                                ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#FDE68A]'
                                : 'bg-[#0D1424] border-slate-700 text-slate-300 hover:border-slate-500'
                            }`}
                          >
                            {net.shortName}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                      {walletVerified ? (
                        <span className="text-xs text-emerald-400 font-semibold flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Ownership Verified
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={verifyingWallet}
                          onClick={() => verifyWalletOwnership()}
                          className="text-xs text-[#38BDF8] hover:underline font-semibold flex items-center gap-1 disabled:opacity-50"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {verifyingWallet ? 'Waiting for signature...' : 'Verify Wallet Ownership (No Gas)'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {solanaWalletAddress && (
                  <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Solana ({solanaProviderName || 'Wallet'})</span>
                      <span className="text-emerald-400">Connected</span>
                    </div>
                    <p className="font-mono text-xs text-slate-200 break-all">{solanaWalletAddress}</p>
                  </div>
                )}

                <div className="flex items-center gap-3">
                  {walletAddress && (
                    <a
                      href={`${activeNetwork.explorerUrl}/address/${walletAddress}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2.5 px-4 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {activeNetwork.explorerName}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => disconnectWallet()}
                    className="flex-1 py-2.5 px-4 rounded-lg border border-rose-500/40 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"
                  >
                    Disconnect Wallet
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {web3Env.hasAnyInjected && (
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('injected')}
                    className="w-full py-3 px-4 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/50 disabled:opacity-60 text-emerald-200 text-sm font-bold flex items-center justify-between transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      {web3Env.activeDAppName
                        ? `Connect ${web3Env.activeDAppName}`
                        : 'Auto-Connect Browser Wallet'}
                    </span>
                    <span className="text-[11px] font-mono">Detected</span>
                  </button>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('metamask')}
                    className="py-2.5 px-3.5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>MetaMask</span>
                    <span className="text-[10px] font-mono">
                      {web3Env.providers.find((p) => p.id === 'metamask')?.detected ? 'Ready' : 'EVM'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('trustwallet')}
                    className="py-2.5 px-3.5 rounded-lg bg-[#0500FF]/20 hover:bg-[#0500FF]/30 border border-[#38BDF8]/50 disabled:opacity-60 text-[#38BDF8] text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>Trust Wallet</span>
                    <span className="text-[10px] font-mono">
                      {web3Env.providers.find((p) => p.id === 'trustwallet')?.detected ? 'Ready' : 'DApp'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('coinbase')}
                    className="py-2.5 px-3.5 rounded-lg bg-[#0052FF]/20 hover:bg-[#0052FF]/30 border border-[#0052FF]/50 disabled:opacity-60 text-blue-200 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>Coinbase Wallet</span>
                    <span className="text-[10px] font-mono">
                      {web3Env.providers.find((p) => p.id === 'coinbase')?.detected ? 'Ready' : 'Extension'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('rainbow')}
                    className="py-2.5 px-3.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/50 disabled:opacity-60 text-indigo-200 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>Rainbow Wallet</span>
                    <span className="text-[10px] font-mono">
                      {web3Env.providers.find((p) => p.id === 'rainbow')?.detected ? 'Ready' : 'EVM'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('binance')}
                    className="py-2.5 px-3.5 rounded-lg bg-[#F3BA2F]/15 hover:bg-[#F3BA2F]/25 border border-[#F3BA2F]/50 disabled:opacity-60 text-[#FDE68A] text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>Binance Web3</span>
                    <span className="text-[10px] font-mono">
                      {web3Env.providers.find((p) => p.id === 'binance')?.detected ? 'Ready' : 'Extension'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('okx')}
                    className="py-2.5 px-3.5 rounded-lg bg-[#111A2E] hover:bg-slate-800 border border-slate-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>OKX Wallet</span>
                    <span className="text-[10px] font-mono">
                      {web3Env.providers.find((p) => p.id === 'okx')?.detected ? 'Ready' : 'Web3'}
                    </span>
                  </button>
                </div>

                {web3Env.hasSolanaInjected && (
                  <button
                    type="button"
                    disabled={connectingWallet}
                    onClick={() => connectWallet('solana')}
                    className="w-full py-2.5 px-3.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 border border-purple-400/50 disabled:opacity-60 text-purple-200 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span>Connect Solana (Phantom / Solflare)</span>
                    <span className="text-[10px] font-mono">SPL</span>
                  </button>
                )}

                {web3Env.eip6963Wallets && web3Env.eip6963Wallets.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <p className="text-[11px] text-slate-400">Detected Browser Extensions (EIP-6963)</p>
                    <div className="flex flex-wrap gap-1.5">
                      {web3Env.eip6963Wallets.map((w) => (
                        <button
                          key={w.uuid}
                          type="button"
                          disabled={connectingWallet}
                          onClick={() => connectWallet('eip6963', { eip6963Uuid: w.uuid })}
                          className="px-2.5 py-1.5 rounded-lg bg-[#070B14] border border-slate-700 hover:border-[#D4AF37] text-[11px] text-slate-200 font-semibold"
                        >
                          {w.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={connectingWallet}
                  onClick={async () => {
                    setWalletModalOpen(false);
                    const connected = await connectWallet('walletconnect');
                    if (!connected) {
                      setWalletModalOpen(true);
                    }
                  }}
                  className="w-full py-3 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-between transition-colors"
                >
                  <span>Connect via WalletConnect</span>
                  <span className="text-xs font-mono">QR / Mobile</span>
                </button>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>Open in wallet app:</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <a href={web3Env.deepLinks.metamask} target="_blank" rel="noopener noreferrer" className="text-[#FDE68A] hover:underline">
                      MetaMask
                    </a>
                    <a href={web3Env.deepLinks.trustwallet} target="_blank" rel="noopener noreferrer" className="text-[#38BDF8] hover:underline">
                      Trust
                    </a>
                    <a href={web3Env.deepLinks.coinbase} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:underline">
                      Coinbase
                    </a>
                    <a href={web3Env.deepLinks.okx} target="_blank" rel="noopener noreferrer" className="text-slate-200 hover:underline">
                      OKX
                    </a>
                  </div>
                </div>
              </div>
            )}

            {walletError && (
              <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>{walletError}</span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-400">
                <a href="/wallet" className="hover:text-white">
                  Open Wallet
                </a>
                <a href="/i-love-sexxx" className="hover:text-[#FDE68A]">
                  I LOVE SEXXX (18+)
                </a>
                <a href="/request-for-enquiries" className="hover:text-[#38BDF8]">
                  Enquiries
                </a>
                {!isActivated && (
                  <a href="/activate-account" className="text-[#FDE68A] hover:underline font-semibold">
                    Activate
                  </a>
                )}
                {isAdmin && (
                  <a href="/admin/dashboard" className="text-[#FDE68A] hover:underline flex items-center gap-1">
                    <Shield className="w-3.5 h-3.5" />
                    Admin Portal
                  </a>
                )}
              </div>
              {firebaseUser && (
                <button
                  type="button"
                  onClick={logout}
                  className="text-rose-400 hover:text-rose-300 font-semibold flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
