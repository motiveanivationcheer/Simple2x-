import React, { useEffect, useState, useCallback } from 'react';
import {
  Coins,
  Upload,
  Code2,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Wallet,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { uploadCloudinaryAsset } from '../lib/uploadProof';
import type { CoinCreationRecord } from '../types';
import { formatBnb, shortAddress } from '../utils/format';
import {
  deployBep20Contract,
  sendBnbTransfer,
  waitForTransactionConfirmation,
} from '../utils/web3Wallet';

const CreateCoinInner: React.FC = () => {
  const {
    firebaseUser,
    userProfile,
    publicConfig,
    authFetch,
    walletAddress,
    connectWallet,
    fetchWalletBalance,
  } = useAuth();

  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [totalSupply, setTotalSupply] = useState('1000000');
  const [decimals, setDecimals] = useState('18');
  const [tokenType, setTokenType] = useState<'standard' | 'mintable' | 'burnable'>('standard');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [payFeeFromBalance, setPayFeeFromBalance] = useState(false);

  const [coins, setCoins] = useState<CoinCreationRecord[]>([]);
  const [soliditySource, setSoliditySource] = useState('');
  const [creationFeeBnb, setCreationFeeBnb] = useState<number>(publicConfig.coinCreationFeeBnb || 0.015);
  const [gasDeployBnb, setGasDeployBnb] = useState<number>(publicConfig.gasEstimate.deployEstimateBnb || 0.00095);

  const [showSourceModal, setShowSourceModal] = useState(false);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [deployStage, setDeployStage] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadCoins = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const res = await authFetch(`/api/coins?_=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        setCoins(data.coins || []);
        if (data.soliditySource) setSoliditySource(data.soliditySource);
        if (typeof data.coinCreationFeeBnb === 'number') setCreationFeeBnb(data.coinCreationFeeBnb);
        if (data.gasEstimate?.deployEstimateBnb) setGasDeployBnb(data.gasEstimate.deployEstimateBnb);
      }
    } catch {
      // Ignore transient network errors when refreshing token list
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    loadCoins();
  }, [loadCoins]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    setUploadingLogo(true);
    setFeedback(null);
    try {
      const asset = await uploadCloudinaryAsset(file, 'coin-logos');
      setLogoUrl(asset.secure_url);
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Logo upload failed.' });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRequestDeploy = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!firebaseUser) {
      window.location.href = '/login';
      return;
    }
    if (!name.trim() || symbol.trim().length < 2) {
      setFeedback({ ok: false, text: 'Provide a token name (2+ chars) and ticker symbol (2–12 chars).' });
      return;
    }
    setShowApprovalModal(true);
  };

  const handleConfirmDeployment = async () => {
    setDeploying(true);
    setFeedback(null);
    try {
      let activeAddr = walletAddress;
      if (!activeAddr) {
        setDeployStage('Connecting Web3 wallet on BSC Mainnet...');
        const connectedAddr = await connectWallet('metamask');
        if (!connectedAddr) {
          throw new Error('Connect MetaMask, Trust Wallet, or WalletConnect to deploy your BEP-20 smart contract.');
        }
        activeAddr = connectedAddr;
      }

      let feeTxHash = '';
      if (creationFeeBnb > 0 && !payFeeFromBalance && publicConfig.receivingWallet) {
        setDeployStage(`Step 1/3: Confirm ${formatBnb(creationFeeBnb)} creation fee in your wallet...`);
        feeTxHash = await sendBnbTransfer({
          from: activeAddr,
          to: publicConfig.receivingWallet,
          amountBnb: creationFeeBnb,
        });
        setDeployStage('Waiting for creation fee confirmation on BSC Mainnet...');
        await waitForTransactionConfirmation(feeTxHash);
      }

      setDeployStage('Step 2/3: Preparing verified BEP-20 bytecode...');
      const prepRes = await authFetch('/api/coins/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          symbol: symbol.trim().toUpperCase(),
          totalSupply: totalSupply.trim(),
          decimals: Number(decimals),
          tokenType,
          description: description.trim(),
          logoUrl,
          deployerAddress: activeAddr,
          feeTxHash: feeTxHash || undefined,
          payFeeFromBalance,
        }),
      });
      const prepJson = await prepRes.json().catch(() => ({}));
      if (!prepRes.ok || !prepJson?.success) {
        throw new Error(prepJson?.error || 'Could not prepare BEP-20 deployment.');
      }

      setDeployStage('Step 3/3: Confirm contract deployment transaction in MetaMask / WalletConnect...');
      const deployTxHash = await deployBep20Contract({
        from: activeAddr!,
        abi: prepJson.artifact.abi,
        bytecode: prepJson.artifact.bytecode,
        name: prepJson.constructorArgs.name,
        symbol: prepJson.constructorArgs.symbol,
        decimals: prepJson.constructorArgs.decimals,
        initialSupplyWhole: prepJson.constructorArgs.initialSupplyWhole,
      });

      setDeployStage('Confirming contract address & verifying bytecode on BSC Mainnet...');
      await waitForTransactionConfirmation(deployTxHash);

      const verRes = await authFetch('/api/coins/verify-deployment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          coinId: prepJson.coin.id,
          deployTxHash,
        }),
      });
      const verJson = await verRes.json().catch(() => ({}));
      if (!verRes.ok || !verJson?.success) {
        throw new Error(verJson?.error || 'Deployment receipt could not be verified.');
      }

      setShowApprovalModal(false);
      setFeedback({
        ok: true,
        text: `Contract deployed and verified on BSC Mainnet at ${verJson.contractAddress}! Submitted for Marketplace review.`,
      });
      setName('');
      setSymbol('');
      setDescription('');
      setLogoUrl('');
      await Promise.all([loadCoins(), fetchWalletBalance()]);
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Contract deployment failed or was cancelled.' });
    } finally {
      setDeploying(false);
      setDeployStage('');
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">CREATE YOUR COIN</h1>
          <p className="text-sm text-slate-400 mt-1">
            Compile and deploy a real BEP-20 smart contract directly from your wallet onto BNB Smart Chain Mainnet (Chain ID 56).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSourceModal(true)}
          className="px-4 py-2 rounded-lg border border-slate-700 bg-[#0D1424] hover:border-[#38BDF8] text-xs font-semibold text-slate-200 inline-flex items-center gap-2 self-start md:self-auto"
        >
          <Code2 className="w-4 h-4 text-[#38BDF8]" />
          Inspect Solidity 0.8.39 Source
        </button>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl border text-xs flex items-start gap-2.5 ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Coin Builder Form */}
        <form
          onSubmit={handleRequestDeploy}
          className="lg:col-span-7 bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Token Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. SIMPLE 2X Governance"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Ticker Symbol</label>
              <input
                type="text"
                required
                maxLength={12}
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="e.g. ICOOL"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Total Supply</label>
              <input
                type="number"
                required
                min="1"
                value={totalSupply}
                onChange={(e) => setTotalSupply(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Decimals (0–18)</label>
              <input
                type="number"
                required
                min="0"
                max="18"
                value={decimals}
                onChange={(e) => setDecimals(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 font-mono tabular-nums text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">BEP-20 Contract Architecture</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'standard', title: 'Standard', desc: 'Fixed supply' },
                { id: 'mintable', title: 'Mintable', desc: 'Owner mint()' },
                { id: 'burnable', title: 'Burnable', desc: 'Holder burn()' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTokenType(opt.id as any)}
                  className={`p-3 rounded-lg border text-left transition-colors ${
                    tokenType === opt.id
                      ? 'bg-[#2563EB]/15 border-[#2563EB] text-white'
                      : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <p className="text-xs font-bold">{opt.title}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Token Logo Upload (JPG / PNG / WEBP)</label>
            <div className="flex items-center gap-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Coin logo preview"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/40 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[#070B14] border border-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                  <Coins className="w-5 h-5" />
                </div>
              )}

              <label className="flex-1 cursor-pointer px-4 py-2.5 rounded-lg border border-dashed border-slate-700 hover:border-[#D4AF37] bg-[#070B14] text-xs text-slate-300 flex items-center justify-center gap-2 transition-colors">
                <Upload className="w-4 h-4 text-[#D4AF37]" />
                <span>{uploadingLogo ? 'Uploading logo...' : logoUrl ? 'Replace Coin Logo' : 'Upload Coin Logo'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-300">Project Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Utility, tokenomics, and ecosystem purpose on BNB Smart Chain..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070B14] border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <button
            type="submit"
            disabled={uploadingLogo || deploying}
            className="w-full py-3 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-60 text-[#070B14] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <Wallet className="w-4 h-4" />
            <span>Review Fees &amp; Deploy BEP-20 Contract</span>
          </button>
        </form>

        {/* Right: Transparent Cost & Launch Specification */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-white">Deployment Cost Breakdown</h2>
            <div className="space-y-2.5 text-xs border-y border-slate-800 py-4">
              <div className="flex justify-between">
                <span className="text-slate-400">Target Network</span>
                <span className="font-semibold text-white">BNB Smart Chain Mainnet (56)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Platform Studio Fee</span>
                <span className="font-mono tabular-nums font-bold text-[#FDE68A]">{formatBnb(creationFeeBnb)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Estimated BSC Network Gas</span>
                <span className="font-mono tabular-nums text-slate-200">{formatBnb(gasDeployBnb)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-800/80 font-bold">
                <span className="text-white">Total Estimated Outlay</span>
                <span className="font-mono tabular-nums text-white">{formatBnb(creationFeeBnb + gasDeployBnb)}</span>
              </div>
            </div>

            {creationFeeBnb > 0 && (
              <label className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={payFeeFromBalance}
                  onChange={(e) => setPayFeeFromBalance(e.target.checked)}
                  className="mt-0.5 accent-[#D4AF37]"
                />
                <span>
                  Deduct {formatBnb(creationFeeBnb)} studio fee from my verified platform BNB balance (
                  {formatBnb(userProfile?.bnb_balance ?? 0)}) instead of sending a separate wallet fee transfer.
                </span>
              </label>
            )}

            <div className="text-xs text-slate-400 leading-relaxed space-y-1.5">
              <p className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <ShieldCheck className="w-4 h-4" />
                Full Wallet Ownership
              </p>
              <p>
                Your connected wallet signs the contract creation transaction directly, receiving 100% of the initial token supply and contract owner rights on-chain.
              </p>
            </div>
          </div>

          {/* Created Coins List */}
          <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-white">Your Deployed Coins ({coins.length})</h2>
            {coins.length === 0 ? (
              <p className="text-xs text-slate-400">
                {firebaseUser
                  ? 'You have not deployed a BEP-20 smart contract yet.'
                  : 'Sign in to view and manage your deployed BEP-20 tokens.'}
              </p>
            ) : (
              <div className="space-y-3">
                {coins.map((c) => (
                  <div key={c.id} className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-white">
                        {c.name} ({c.symbol})
                      </span>
                      <span
                        className={`text-[11px] font-semibold capitalize ${
                          c.approval_status === 'approved'
                            ? 'text-emerald-400'
                            : c.approval_status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {c.deploy_status === 'deployed' ? `Marketplace: ${c.approval_status}` : c.deploy_status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 font-mono tabular-nums">
                      Supply: {Number(c.total_supply).toLocaleString()} · {c.token_type}
                    </p>
                    {c.contract_address && (
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="font-mono text-slate-300">{shortAddress(c.contract_address)}</span>
                        <a
                          href={`${publicConfig.explorerUrl}/token/${c.contract_address}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                        >
                          BscScan
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Explicit Deployment Approval Modal */}
      {showApprovalModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !deploying && setShowApprovalModal(false)}
        >
          <div
            className="w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5 animate-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-white">Approve BEP-20 Deployment</h3>
                <p className="text-xs text-slate-400 mt-0.5">Review parameters before wallet signature</p>
              </div>
              {!deploying && (
                <button
                  type="button"
                  onClick={() => setShowApprovalModal(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="p-4 rounded-lg bg-[#070B14] border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Token</span>
                <span className="font-bold text-white">
                  {name} ({symbol})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Supply &amp; Decimals</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {Number(totalSupply).toLocaleString()} · {decimals}d
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Variant</span>
                <span className="capitalize text-slate-200">{tokenType} BEP-20</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Platform Creation Fee</span>
                <span className="font-mono tabular-nums text-[#FDE68A]">{formatBnb(creationFeeBnb)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Est. Gas Fee</span>
                <span className="font-mono tabular-nums text-slate-200">{formatBnb(gasDeployBnb)}</span>
              </div>
            </div>

            {deployStage && (
              <div className="p-3 rounded-lg bg-[#2563EB]/15 border border-[#2563EB]/40 text-xs text-blue-200">
                {deployStage}
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={deploying}
                onClick={() => setShowApprovalModal(false)}
                className="flex-1 py-2.5 px-4 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deploying}
                onClick={handleConfirmDeployment}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold disabled:opacity-60"
              >
                {deploying ? 'Deploying...' : 'Approve & Deploy Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Solidity Source Viewer Modal */}
      {showSourceModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowSourceModal(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] flex flex-col bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">Verified BEP-20 Solidity Source (v0.8.39)</h3>
                <p className="text-xs text-slate-400">Standard · Mintable · Burnable contracts</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSourceModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-5 overflow-auto text-xs font-mono text-slate-300 bg-[#070B14] leading-relaxed">
              {soliditySource || '// Connect and sign in to load full Solidity contract source.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};

export const CreateCoinPage: React.FC = () => (
  <AppShell activePath="/create-coin">
    <CreateCoinInner />
  </AppShell>
);
