import React, { useState, useEffect, useCallback } from 'react';
import { RefreshCw, CheckCircle2, XCircle, Globe, Shield, KeyRound, Activity, AlertTriangle, Wallet, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { shortAddress, formatUsd, formatTokenQty } from '../utils/format';

export const AdminMultichainTab: React.FC = () => {
  const { authFetch } = useAuth();
  const [data, setData] = useState<any>(null);
  const [treasury, setTreasury] = useState<any>(null);
  const [thirdwebStatus, setThirdwebStatus] = useState<any>(null);
  const [verifyingThirdweb, setVerifyingThirdweb] = useState(false);
  const [showTestnetWallets, setShowTestnetWallets] = useState(false);
  const [walletDrafts, setWalletDrafts] = useState<Record<string, { address: string; isEnabled: boolean; feeOverride: string }>>({});
  const [savingChain, setSavingChain] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rpcDrafts, setRpcDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, tRes, twRes] = await Promise.all([
        authFetch('/api/admin/multichain/overview', { cache: 'no-store' }),
        authFetch('/api/admin/treasury', { cache: 'no-store' }),
        authFetch('/api/admin/thirdweb/status', { cache: 'no-store' }),
      ]);
      const json = await res.json().catch(() => ({}));
      const tJson = await tRes.json().catch(() => ({}));
      const twJson = await twRes.json().catch(() => ({}));
      if (res.ok && json?.success) {
        setData(json);
      } else {
        setError(json?.error || 'Could not load multichain admin overview.');
      }
      if (tRes.ok && tJson?.success) {
        setTreasury(tJson);
        const drafts: Record<string, { address: string; isEnabled: boolean; feeOverride: string }> = {};
        for (const w of tJson.wallets || []) {
          drafts[String(w.chainId)] = {
            address: w.walletAddress || '',
            isEnabled: Boolean(w.isEnabled),
            feeOverride: w.feePercentOverride !== null && w.feePercentOverride !== undefined ? String(w.feePercentOverride) : '',
          };
        }
        setWalletDrafts(drafts);
      }
      if (twRes.ok && twJson?.success) {
        setThirdwebStatus(twJson);
      }
    } catch (err: any) {
      setError(err?.message || 'Network error.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const handleVerifyThirdweb = async () => {
    setVerifyingThirdweb(true);
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/admin/thirdweb/status?verify=1', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setError(json?.error || 'Could not verify thirdweb API status.');
      } else {
        setThirdwebStatus(json);
        if (json?.verification?.authenticated) {
          setNotice(
            json.verification.projectWalletAvailable
              ? 'thirdweb API authenticated and Project Wallet detected.'
              : 'thirdweb API authenticated, but no server Project Wallet was returned yet.'
          );
        } else {
          setError(json?.verification?.error || 'thirdweb authentication check did not pass.');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Network error verifying thirdweb.');
    } finally {
      setVerifyingThirdweb(false);
    }
  };

  const handleSaveTreasuryWallet = async (chainId: string, networkName: string) => {
    const draft = walletDrafts[chainId];
    if (!draft) return;
    setSavingChain(chainId);
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/admin/treasury', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chainId,
          walletAddress: draft.address.trim(),
          isEnabled: draft.isEnabled,
          feePercentOverride: draft.feeOverride.trim() === '' ? null : Number(draft.feeOverride),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setError(json?.error || `Failed to save treasury wallet for ${networkName}.`);
      } else {
        setNotice(`Treasury settings saved for ${networkName}.`);
        load();
      }
    } catch (err: any) {
      setError(err?.message || 'Network error.');
    } finally {
      setSavingChain(null);
    }
  };

  const handleToggleNetwork = async (chainId: string, currentActive: number) => {
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/admin/multichain/networks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chainId, isActive: Number(currentActive) !== 1 }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setError(json?.error || 'Failed to toggle network.');
      } else {
        setNotice(`Network ${chainId} updated.`);
        load();
      }
    } catch {}
  };

  const handleSaveRpc = async (chainId: string) => {
    const rpcUrlOverride = (rpcDrafts[chainId] ?? '').trim();
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/admin/multichain/networks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chainId, rpcUrlOverride }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setError(json?.error || 'RPC URL rejected (must be public HTTPS).');
      } else {
        setNotice(`RPC override saved for chain ${chainId}.`);
        load();
      }
    } catch {}
  };

  const handleTokenAction = async (tokenId: string, action: 'verify' | 'list' | 'delist' | 'suspend') => {
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch('/api/admin/multichain/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tokenId, action }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setError(json?.error || 'Token action failed.');
      } else {
        setNotice(`Token marked as ${json.listingStatus}.`);
        load();
      }
    } catch {}
  };

  const providers = data?.providers || {};
  const wallets = data?.connectedWallets || [];
  const devTokens = data?.registeredTokens || [];
  const networks = data?.networks || [];
  const trades = data?.trades || [];
  const failedTrades = data?.failedTrades || [];
  const apiKeys = data?.apiKeys || [];
  const activityLogs = data?.activityLogs || [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Multichain &amp; Developer Administration</h2>
          <p className="text-xs text-slate-400">
            Monitor connected wallets, registered tokens, networks, trades, API keys, and audit logs.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs">{error}</div>
      )}
      {notice && (
        <div className="p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-200 text-xs">
          {notice}
        </div>
      )}

      {/* Integration Status Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
        {[
          { label: '0x Swap API v2', ok: Boolean(providers.zeroXConfigured) },
          { label: 'LI.FI Bridge Key', ok: Boolean(providers.lifiApiKeySet) },
          { label: 'Alchemy RPC Key', ok: Boolean(providers.alchemyApiKeySet) },
          { label: 'CoinGecko Key', ok: Boolean(providers.coingeckoApiKeySet) },
        ].map((item) => (
          <div
            key={item.label}
            className="p-3 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-between"
          >
            <span className="text-slate-300 font-semibold">{item.label}</span>
            {item.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <span className="text-[10px] text-amber-300 font-mono">Public Fallback</span>
            )}
          </div>
        ))}
      </div>

      {/* thirdweb API & Project Wallet Verification */}
      <div className="rounded-xl border border-[#38BDF8]/30 bg-[#0D1424] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-[#38BDF8]" /> thirdweb API &amp; Project Wallet Status
            </h3>
            <p className="text-[11px] text-slate-400">
              Secret keys remain encrypted server-side in Cloudflare Secrets and are never exposed to browsers.
              Customer trades always use user-signed wallets.
            </p>
          </div>
          <button
            type="button"
            disabled={verifyingThirdweb}
            onClick={handleVerifyThirdweb}
            className="px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8] hover:bg-[#38BDF8]/25 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifyingThirdweb ? 'animate-spin' : ''}`} />
            {verifyingThirdweb ? 'Verifying...' : 'Verify thirdweb Auth & Project Wallet'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1">
            <span className="text-slate-400 block text-[10px] uppercase tracking-wider">PUBLIC_THIRDWEB_CLIENT_ID</span>
            {thirdwebStatus?.config?.publicClientIdConfigured ? (
              <span className="text-emerald-400 font-mono font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {thirdwebStatus.config.publicClientIdPreview}
              </span>
            ) : (
              <span className="text-amber-300 font-semibold">Not configured</span>
            )}
          </div>
          <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1">
            <span className="text-slate-400 block text-[10px] uppercase tracking-wider">THIRDWEB_SECRET_KEY</span>
            {thirdwebStatus?.config?.secretKeyConfigured ? (
              <span className="text-emerald-400 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Configured (encrypted server secret)
              </span>
            ) : (
              <span className="text-amber-300 font-semibold">Not configured</span>
            )}
          </div>
          <div className="p-3 rounded-lg bg-[#070B14] border border-slate-800 space-y-1">
            <span className="text-slate-400 block text-[10px] uppercase tracking-wider">DEVELOPER_TREASURY_ADDRESS</span>
            {thirdwebStatus?.config?.developerTreasuryConfigured ? (
              <span className="text-emerald-400 font-mono font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {shortAddress(thirdwebStatus.config.developerTreasuryAddress)}
              </span>
            ) : (
              <span className="text-amber-300 font-semibold">Not configured</span>
            )}
          </div>
        </div>

        {thirdwebStatus?.verification && (
          <div
            className={`p-3 rounded-lg border text-xs space-y-2 ${
              thirdwebStatus.verification.authenticated
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-100'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {thirdwebStatus.verification.authenticated
                  ? `Authenticated (HTTP ${thirdwebStatus.verification.httpStatus ?? 200})`
                  : `Verification Failed${thirdwebStatus.verification.httpStatus ? ` (HTTP ${thirdwebStatus.verification.httpStatus})` : ''}`}
              </span>
              <span className="text-[10px] font-mono opacity-80">
                Checked {new Date(thirdwebStatus.verification.checkedAt).toLocaleTimeString()}
              </span>
            </div>
            {thirdwebStatus.verification.error && (
              <p className="text-[11px]">{thirdwebStatus.verification.error}</p>
            )}
            {Array.isArray(thirdwebStatus.verification.projectWallets) &&
              thirdwebStatus.verification.projectWallets.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-white/10">
                  <p className="text-[10px] uppercase tracking-wider opacity-80">Detected Project Wallets</p>
                  {thirdwebStatus.verification.projectWallets.map((pw: any) => (
                    <div key={pw.address} className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <span>{pw.address}</span>
                      <span className="text-[10px] opacity-80">{pw.label || pw.type}</span>
                    </div>
                  ))}
                </div>
              )}
          </div>
        )}

        {thirdwebStatus?.config && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-slate-300 pt-1">
            <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800/80">
              <span className="text-slate-400 block text-[10px] uppercase tracking-wider mb-1">
                Supported EVM Networks ({thirdwebStatus.config.evmMainnetCount} Mainnet · {thirdwebStatus.config.evmTestnetCount} Testnet)
              </span>
              <p className="font-mono text-slate-200 leading-relaxed">
                {(thirdwebStatus.config.supportedNetworks || [])
                  .filter((n: any) => n.thirdwebEvmCompatible && !n.isTestnet)
                  .map((n: any) => `${n.shortName} (${n.chainId})`)
                  .join(' · ')}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800/80">
              <span className="text-slate-400 block text-[10px] uppercase tracking-wider mb-1">
                Client Wallet Support (User-Authorized Signatures)
              </span>
              <p className="text-slate-200 leading-relaxed">
                MetaMask · Trust Wallet · {thirdwebStatus.config.walletConnectConfigured ? 'WalletConnect (Active)' : 'WalletConnect (Needs Project ID)'} · Mobile Deep Links · External Browsers · Desktop Extensions · EIP-6963
              </p>
            </div>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-4 rounded-xl bg-[#0D1424] border border-slate-800">
          <p className="text-slate-400">Verified Wallets</p>
          <p className="text-xl font-extrabold font-mono text-white mt-1">{wallets.length}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1424] border border-slate-800">
          <p className="text-slate-400">Developer Tokens</p>
          <p className="text-xl font-extrabold font-mono text-[#FDE68A] mt-1">{devTokens.length}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1424] border border-slate-800">
          <p className="text-slate-400">Multichain Trades</p>
          <p className="text-xl font-extrabold font-mono text-emerald-400 mt-1">{trades.length}</p>
        </div>
        <div className="p-4 rounded-xl bg-[#0D1424] border border-slate-800">
          <p className="text-slate-400">Failed Trades</p>
          <p className="text-xl font-extrabold font-mono text-rose-400 mt-1">{failedTrades.length}</p>
        </div>
      </div>

      {/* Developer Treasury Wallets (Public Receiving Addresses Only) */}
      <div className="rounded-xl border border-[#D4AF37]/40 bg-[#0D1424] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-[#D4AF37]" /> Developer Treasury Receiving Wallets
            </h3>
            <p className="text-[11px] text-slate-400">
              Global configured developer fee: <strong className="text-[#FDE68A]">{treasury?.globalFeePercent ?? 30}%</strong>.
              Public receiving addresses only — private keys and seed phrases are rejected. Test on testnets before enabling mainnets.
            </p>
          </div>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showTestnetWallets}
              onChange={(e) => setShowTestnetWallets(e.target.checked)}
              className="rounded border-slate-700 bg-[#070B14]"
            />
            Show Testnets
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-3">Network</th>
                <th className="py-2 pr-3">Public Receiving Address</th>
                <th className="py-2 pr-3">Fee % Override</th>
                <th className="py-2 pr-3">Routing</th>
                <th className="py-2">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(treasury?.wallets || [])
                .filter((w: any) => showTestnetWallets || !w.isTestnet)
                .map((w: any) => {
                  const key = String(w.chainId);
                  const draft = walletDrafts[key] || { address: w.walletAddress || '', isEnabled: Boolean(w.isEnabled), feeOverride: '' };
                  return (
                    <tr key={key}>
                      <td className="py-2 pr-3 font-semibold text-white whitespace-nowrap">
                        {w.networkName}{' '}
                        {w.isTestnet && <span className="text-[10px] text-amber-400">(Test)</span>}
                        <span className="block text-[10px] font-mono text-slate-500">
                          {w.source === 'env' ? 'from env' : w.source === 'database' ? 'saved in D1' : 'not set'}
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="text"
                          value={draft.address}
                          placeholder={w.family === 'solana' ? 'Solana public address...' : '0x... public address'}
                          onChange={(e) =>
                            setWalletDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, address: e.target.value },
                            }))
                          }
                          className="w-64 px-2 py-1 rounded bg-[#070B14] border border-slate-700 text-[11px] font-mono text-white"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min="0"
                          max="50"
                          step="0.1"
                          value={draft.feeOverride}
                          placeholder={`${treasury?.globalFeePercent ?? 30}%`}
                          onChange={(e) =>
                            setWalletDrafts((prev) => ({
                              ...prev,
                              [key]: { ...draft, feeOverride: e.target.value },
                            }))
                          }
                          className="w-20 px-2 py-1 rounded bg-[#070B14] border border-slate-700 text-[11px] font-mono text-white"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.isEnabled}
                            onChange={(e) =>
                              setWalletDrafts((prev) => ({
                                ...prev,
                                [key]: { ...draft, isEnabled: e.target.checked },
                              }))
                            }
                            className="rounded border-slate-700 bg-[#070B14]"
                          />
                          <span className={draft.isEnabled ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                            {draft.isEnabled ? 'Enabled' : 'Off'}
                          </span>
                        </label>
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          disabled={savingChain === key}
                          onClick={() => handleSaveTreasuryWallet(key, w.networkName)}
                          className="px-2.5 py-1 rounded bg-[#D4AF37] text-[#070B14] hover:bg-[#EAB308] text-[11px] font-bold disabled:opacity-50"
                        >
                          {savingChain === key ? 'Saving...' : 'Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Private Developer Fee Earnings Ledger */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Shield className="w-4 h-4 text-emerald-400" /> Verified Developer Fee Earnings (Private)
          </h3>
          <div className="flex flex-wrap gap-3 text-[11px] font-mono">
            <span className="text-emerald-400">Paid: {treasury?.earnings?.paidCount ?? 0}</span>
            <span className="text-amber-300">Pending: {treasury?.earnings?.pendingCount ?? 0}</span>
            <span className="text-rose-400">Failed/Mismatch: {treasury?.earnings?.failedCount ?? 0}</span>
            <span className="text-[#FDE68A]">Paid USD: {formatUsd(treasury?.earnings?.totalPaidUsd ?? 0)}</span>
          </div>
        </div>

        {(treasury?.earnings?.earnings || []).length === 0 ? (
          <p className="text-xs text-slate-500">
            No trade fee earnings recorded yet. Earnings are only marked PAID after blockchain confirmation.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Network</th>
                  <th className="py-2 pr-3">Token Bought</th>
                  <th className="py-2 pr-3">Buyer Wallet</th>
                  <th className="py-2 pr-3">Fee %</th>
                  <th className="py-2 pr-3">Fee Amount</th>
                  <th className="py-2 pr-3">Treasury</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Tx Links</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(treasury?.earnings?.earnings || []).map((e: any) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3 text-[11px] text-slate-400 whitespace-nowrap">
                      {new Date(e.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-2 pr-3 text-white whitespace-nowrap">{e.network_name}</td>
                    <td className="py-2 pr-3 font-semibold text-white">{e.token_purchased_symbol}</td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{shortAddress(e.user_wallet_address)}</td>
                    <td className="py-2 pr-3 font-mono text-[#FDE68A]">{e.developer_fee_percent}%</td>
                    <td className="py-2 pr-3 font-mono text-emerald-300">
                      {formatTokenQty(e.fee_amount, e.fee_token_symbol, 6)}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-400">{shortAddress(e.developer_receiving_address)}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`font-semibold uppercase text-[10px] ${
                          e.payment_status === 'paid'
                            ? 'text-emerald-400'
                            : e.payment_status === 'failed' || e.payment_status === 'unverified_mismatch'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                        title={e.verification_note || ''}
                      >
                        {e.payment_status}
                      </span>
                    </td>
                    <td className="py-2 whitespace-nowrap space-x-2">
                      {e.explorerUrl && (
                        <a href={e.explorerUrl} target="_blank" rel="noopener noreferrer" className="text-[#38BDF8] hover:underline inline-flex items-center gap-0.5 font-mono text-[10px]">
                          Swap <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      {e.feeExplorerUrl && (
                        <a href={e.feeExplorerUrl} target="_blank" rel="noopener noreferrer" className="text-[#FDE68A] hover:underline inline-flex items-center gap-0.5 font-mono text-[10px]">
                          Fee <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Network Controls */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Globe className="w-4 h-4 text-[#38BDF8]" /> Configured Networks &amp; RPC Overrides
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 pr-3">Network</th>
                <th className="py-2 pr-3">Chain ID</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Custom HTTPS RPC</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {networks.map((n: any) => (
                <tr key={n.chain_id}>
                  <td className="py-2 pr-3 font-semibold text-white">
                    {n.name} {Number(n.is_testnet) === 1 && <span className="text-[10px] text-amber-400">(Test)</span>}
                  </td>
                  <td className="py-2 pr-3 font-mono text-slate-400">{n.chain_id}</td>
                  <td className="py-2 pr-3">
                    {Number(n.is_active) === 1 ? (
                      <span className="text-emerald-400 font-semibold">Active</span>
                    ) : (
                      <span className="text-rose-400 font-semibold">Disabled</span>
                    )}
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder={n.rpc_url_override || 'https://... (optional)'}
                        value={rpcDrafts[n.chain_id] ?? ''}
                        onChange={(e) => setRpcDrafts((prev) => ({ ...prev, [n.chain_id]: e.target.value }))}
                        className="px-2 py-1 rounded bg-[#070B14] border border-slate-700 text-[11px] font-mono text-white w-48"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveRpc(String(n.chain_id))}
                        className="px-2 py-1 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 text-[11px] font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  </td>
                  <td className="py-2">
                    <button
                      type="button"
                      onClick={() => handleToggleNetwork(String(n.chain_id), Number(n.is_active))}
                      className="text-[#38BDF8] hover:underline font-semibold"
                    >
                      {Number(n.is_active) === 1 ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Developer Token Moderation */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Shield className="w-4 h-4 text-[#D4AF37]" /> Developer Registered Tokens
        </h3>
        {devTokens.length === 0 ? (
          <p className="text-xs text-slate-500">No developer-registered tokens yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Symbol</th>
                  <th className="py-2 pr-3">Chain</th>
                  <th className="py-2 pr-3">Contract</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {devTokens.map((t: any) => (
                  <tr key={t.id}>
                    <td className="py-2 pr-3 font-bold text-white">{t.symbol}</td>
                    <td className="py-2 pr-3 font-mono text-slate-400">{t.chain_id}</td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{shortAddress(t.contract_address)}</td>
                    <td className="py-2 pr-3 text-[#FDE68A] font-semibold">{t.listing_status}</td>
                    <td className="py-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => handleTokenAction(t.id, 'verify')} className="text-emerald-400 hover:underline">
                        Verify
                      </button>
                      <button type="button" onClick={() => handleTokenAction(t.id, 'list')} className="text-[#38BDF8] hover:underline">
                        List
                      </button>
                      <button type="button" onClick={() => handleTokenAction(t.id, 'delist')} className="text-amber-300 hover:underline">
                        Delist
                      </button>
                      <button type="button" onClick={() => handleTokenAction(t.id, 'suspend')} className="text-rose-400 hover:underline">
                        Suspend
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Connected Wallets & API Keys */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-emerald-400" /> Verified Wallets
          </h3>
          {wallets.length === 0 ? (
            <p className="text-xs text-slate-500">No signature-verified wallets recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
              {wallets.map((w: any) => (
                <div key={w.id} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="font-mono text-white">{shortAddress(w.wallet_address)}</p>
                    <p className="text-[10px] text-slate-400">Chain {w.chain_id} · {w.provider}</p>
                  </div>
                  {Number(w.signature_verified) === 1 ? (
                    <span className="text-emerald-400 text-[11px] font-semibold">Verified</span>
                  ) : (
                    <span className="text-slate-400 text-[11px]">Unverified</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-[#38BDF8]" /> Developer API Keys ({apiKeys.length})
          </h3>
          {apiKeys.length === 0 ? (
            <p className="text-xs text-slate-500">No developer API keys issued yet.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
              {apiKeys.map((k: any) => (
                <div key={k.id} className="p-2.5 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">{k.name}</p>
                    <p className="text-[10px] font-mono text-slate-400">{k.key_prefix} · {k.request_count} calls</p>
                  </div>
                  {k.status === 'active' ? (
                    <span className="text-emerald-400 text-[11px] font-semibold">Active</span>
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Admin Activity Audit Log */}
      <div className="rounded-xl border border-slate-800 bg-[#0D1424] p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-amber-300" /> Admin Activity Logs
        </h3>
        {activityLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No admin actions recorded yet.</p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
            {activityLogs.map((l: any) => (
              <div key={l.id} className="p-2 rounded bg-[#070B14] border border-slate-800/80 flex items-center justify-between gap-2">
                <span className="text-slate-200">
                  <strong className="text-[#FDE68A]">{l.action}</strong> on {l.entity_type}:{l.entity_id || '—'}
                </span>
                <span className="text-[10px] text-slate-500">{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
