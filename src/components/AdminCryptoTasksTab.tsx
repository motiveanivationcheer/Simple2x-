import React, { useEffect, useState, useCallback } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  ExternalLink,
  AlertCircle,
  Eye,
  X,
  ShieldCheck,
  Coins,
  FileImage,
  ArrowUpRight,
  Clock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { shortAddress, formatReceiptDate } from '../utils/format';

interface TokenTotal {
  symbol: string;
  network: string;
  amount: string;
}

interface CryptoOverviewSummary {
  tasksCreated: number;
  tasksFunded: number;
  activeTasks: number;
  unfundedTasks: number;
  uploadedProofs: number;
  pendingSubmissions: number;
  resubmitRequested: number;
  approvedSubmissions: number;
  rejectedSubmissions: number;
  pendingPayouts: number;
  confirmedPayouts: number;
  failedPayouts: number;
  totalPaidByToken: TokenTotal[];
  developerFeesByToken: TokenTotal[];
}

interface OverviewResponse {
  success: boolean;
  feePercent: number;
  summary: CryptoOverviewSummary;
  tasks: any[];
  submissions: any[];
  proofs: any[];
  developerFees: any[];
  payouts: any[];
  earnerWallets: any[];
  error?: string;
}

type SubView = 'tasks' | 'proofs' | 'fees' | 'payouts';

export const AdminCryptoTasksTab: React.FC = () => {
  const { authFetch } = useAuth();
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [subView, setSubView] = useState<SubView>('payouts');
  const [previewProof, setPreviewProof] = useState<any | null>(null);
  const [txHashInputs, setTxHashInputs] = useState<Record<string, string>>({});
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/crypto-tasks');
      const json: OverviewResponse = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || 'Failed to load crypto tasks overview.');
      } else {
        setData(json);
      }
    } catch (err: any) {
      setError(err?.message || 'Network error loading crypto tasks.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleVerifyPayout = async (payoutId: string, existingTxHash?: string | null) => {
    const manualHash = (txHashInputs[payoutId] || '').trim();
    const txHash = manualHash || String(existingTxHash || '').trim();
    if (!txHash) {
      setFeedback({ ok: false, text: 'Enter a confirmed on-chain payout transaction hash (0x...) first.' });
      return;
    }
    setVerifyingId(payoutId);
    setFeedback(null);
    try {
      const res = await authFetch('/api/tasks/crypto/verify-payout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payoutId, txHash }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ ok: false, text: json.error || 'On-chain payout verification failed.' });
      } else {
        setFeedback({ ok: true, text: `Payout ${payoutId} verified and confirmed on-chain.` });
        setTxHashInputs((prev) => {
          const next = { ...prev };
          delete next[payoutId];
          return next;
        });
        await loadOverview();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Failed to verify payout.' });
    } finally {
      setVerifyingId(null);
    }
  };

  const s = data?.summary;

  return (
    <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Coins className="w-4 h-4 text-[#F3BA2F]" />
            Multichain Crypto Tasks, Proofs &amp; Payouts
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real on-chain escrow monitoring, uploaded proofs, {data?.feePercent ?? 30}% developer fees, and verified payouts.
          </p>
        </div>
        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111A2E] border border-slate-700 text-xs font-medium text-slate-200 hover:border-[#F3BA2F]/60 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback && (
        <div
          className={`mx-5 mt-4 px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-slate-400 hover:text-white">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="m-5 p-4 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="p-8 text-center text-xs text-slate-400">Loading multichain crypto task telemetry…</div>
      ) : s ? (
        <div className="p-5 space-y-5">
          {/* KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 rounded-lg bg-[#080E1A] border border-slate-800">
              <p className="text-[11px] text-slate-400">Tasks Created</p>
              <p className="text-lg font-bold font-mono text-white mt-0.5">{s.tasksCreated}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {s.activeTasks} active · {s.tasksFunded} funded · {s.unfundedTasks} unfunded
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#080E1A] border border-slate-800">
              <p className="text-[11px] text-slate-400">Uploaded Proofs</p>
              <p className="text-lg font-bold font-mono text-[#FDE68A] mt-0.5">{s.uploadedProofs}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">{s.resubmitRequested} awaiting resubmit</p>
            </div>
            <div className="p-3 rounded-lg bg-[#080E1A] border border-slate-800">
              <p className="text-[11px] text-slate-400">Submissions</p>
              <p className="text-lg font-bold font-mono text-white mt-0.5">
                {s.pendingSubmissions + s.approvedSubmissions + s.rejectedSubmissions + s.resubmitRequested}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {s.pendingSubmissions} pend · {s.approvedSubmissions} ok · {s.rejectedSubmissions} rej
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#080E1A] border border-slate-800">
              <p className="text-[11px] text-slate-400">Payouts Pending</p>
              <p className="text-lg font-bold font-mono text-amber-300 mt-0.5">{s.pendingPayouts}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {s.confirmedPayouts} confirmed · {s.failedPayouts} failed
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#080E1A] border border-slate-800">
              <p className="text-[11px] text-slate-400">Total Paid (Verified)</p>
              {s.totalPaidByToken.length === 0 ? (
                <p className="text-xs font-mono text-slate-500 mt-1">0</p>
              ) : (
                <div className="mt-1 space-y-0.5 max-h-16 overflow-y-auto">
                  {s.totalPaidByToken.map((t, i) => (
                    <p key={i} className="text-xs font-mono text-emerald-400 truncate" title={`${t.amount} ${t.symbol} (${t.network})`}>
                      {t.amount} {t.symbol}
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="p-3 rounded-lg bg-[#080E1A] border border-slate-800">
              <p className="text-[11px] text-slate-400">Dev Fees ({data?.feePercent ?? 30}%)</p>
              {s.developerFeesByToken.length === 0 ? (
                <p className="text-xs font-mono text-slate-500 mt-1">0</p>
              ) : (
                <div className="mt-1 space-y-0.5 max-h-16 overflow-y-auto">
                  {s.developerFeesByToken.map((t, i) => (
                    <p key={i} className="text-xs font-mono text-[#F3BA2F] truncate" title={`${t.amount} ${t.symbol} (${t.network})`}>
                      {t.amount} {t.symbol}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sub-navigation */}
          <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
            {(
              [
                { id: 'payouts', label: `Payouts (${data?.payouts.length || 0})` },
                { id: 'tasks', label: `Crypto Tasks (${data?.tasks.length || 0})` },
                { id: 'proofs', label: `Proofs (${data?.proofs.length || 0})` },
                { id: 'fees', label: `Developer Fees (${data?.developerFees.length || 0})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubView(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  subView === item.id
                    ? 'bg-[#F3BA2F]/15 border-[#F3BA2F]/50 text-[#FDE68A]'
                    : 'bg-[#080E1A] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Payouts table */}
          {subView === 'payouts' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2.5 px-3">Recipient &amp; Task</th>
                    <th className="py-2.5 px-3">Network</th>
                    <th className="py-2.5 px-3 text-right">Net / Fee</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Verify / Settle On-Chain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {!data?.payouts.length ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">No crypto payouts recorded yet.</td>
                    </tr>
                  ) : (
                    data.payouts.map((cp: any) => {
                      const isConfirmed = cp.status === 'confirmed';
                      return (
                        <tr key={cp.id} className="hover:bg-[#111A2E]/50 align-top">
                          <td className="py-2.5 px-3">
                            <p className="font-mono text-white text-[11px]">{shortAddress(cp.recipient_address || '') || '—'}</p>
                            <p className="text-[11px] text-slate-400 truncate max-w-[200px]">
                              {cp.task_title || cp.payout_type}
                            </p>
                            <p className="text-[10px] text-slate-500">{formatReceiptDate(cp.created_at)}</p>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="text-slate-200">{cp.network_name}</span>
                            {cp.is_testnet ? (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]">
                                Testnet
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            <p className="text-emerald-400">
                              {cp.net_amount} {cp.token_symbol}
                            </p>
                            {cp.fee_amount && cp.fee_amount !== '0' ? (
                              <p className="text-[10px] text-[#F3BA2F]">
                                Fee: {cp.fee_amount} {cp.token_symbol}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-2.5 px-3">
                            {isConfirmed ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[11px]">
                                <ShieldCheck className="w-3 h-3" /> confirmed
                              </span>
                            ) : cp.status === 'failed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[11px]">
                                <XCircle className="w-3 h-3" /> failed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[11px]">
                                <Clock className="w-3 h-3" /> {cp.status}
                              </span>
                            )}
                            {cp.explorer_url && (
                              <a
                                href={cp.explorer_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 flex items-center gap-1 text-[10px] text-sky-400 hover:underline"
                              >
                                Explorer <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {isConfirmed ? (
                              <span className="text-[11px] font-mono text-slate-400">
                                {shortAddress(cp.tx_hash || '')}
                              </span>
                            ) : (
                              <div className="flex flex-col sm:flex-row gap-1.5 min-w-[220px]">
                                <input
                                  type="text"
                                  value={txHashInputs[cp.id] ?? ''}
                                  onChange={(e) =>
                                    setTxHashInputs((prev) => ({ ...prev, [cp.id]: e.target.value }))
                                  }
                                  placeholder={cp.tx_hash ? shortAddress(cp.tx_hash) : '0x settlement txHash'}
                                  className="flex-1 min-w-0 px-2 py-1 rounded bg-[#080E1A] border border-slate-700 text-[11px] font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-[#F3BA2F]"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleVerifyPayout(cp.id, cp.tx_hash)}
                                  disabled={verifyingId === cp.id}
                                  className="px-2.5 py-1 rounded bg-[#F3BA2F] text-[#0B1220] text-[11px] font-semibold hover:bg-[#FDE68A] disabled:opacity-50 whitespace-nowrap"
                                >
                                  {verifyingId === cp.id ? 'Verifying…' : 'Verify On-Chain'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Tasks table */}
          {subView === 'tasks' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2.5 px-3">Task &amp; Creator</th>
                    <th className="py-2.5 px-3">Network / Token</th>
                    <th className="py-2.5 px-3 text-right">Budget / Remaining</th>
                    <th className="py-2.5 px-3 text-right">Slots</th>
                    <th className="py-2.5 px-3">Funding / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {!data?.tasks.length ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">No tasks created yet.</td>
                    </tr>
                  ) : (
                    data.tasks.map((t: any) => (
                      <tr key={t.id} className="hover:bg-[#111A2E]/50">
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-white">{t.title}</p>
                          <p className="text-[10px] text-slate-400">{t.creator_email || t.creator_id}</p>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="text-slate-200">{t.network_name || t.network_key || 'BNB Legacy'}</p>
                          <p className="text-[10px] font-mono text-[#FDE68A]">
                            {t.reward_token_symbol || 'BNB'}
                            {t.is_testnet ? ' · testnet' : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <p className="text-white">
                            {t.total_budget_crypto ?? t.total_budget_bnb ?? '0'} {t.reward_token_symbol || 'BNB'}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Rem: {t.remaining_budget_crypto ?? t.remaining_escrow_bnb ?? '0'}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                          {t.completed_workers ?? 0}/{t.workers_required ?? 0}
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                              t.funding_status === 'funded'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : t.funding_status === 'unfunded'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-slate-700/50 text-slate-300'
                            }`}
                          >
                            {t.funding_status || 'legacy'}
                          </span>
                          <span className="ml-1.5 text-[10px] text-slate-400">{t.status}</span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Proofs table */}
          {subView === 'proofs' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2.5 px-3">Proof</th>
                    <th className="py-2.5 px-3">Task / Submission</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Uploaded</th>
                    <th className="py-2.5 px-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {!data?.proofs.length ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">No proofs uploaded yet.</td>
                    </tr>
                  ) : (
                    data.proofs.map((p: any) => (
                      <tr key={p.id} className="hover:bg-[#111A2E]/50">
                        <td className="py-2.5 px-3 flex items-center gap-2">
                          <FileImage className="w-4 h-4 text-slate-400 shrink-0" />
                          <span className="text-white truncate max-w-[160px]">{p.proof_type || 'screenshot'}</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-slate-400">
                          <div>{p.task_id}</div>
                          <div>{p.submission_id}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-700/60 text-slate-200 text-[10px]">
                            {p.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-400">{formatReceiptDate(p.created_at)}</td>
                        <td className="py-2.5 px-3 text-right">
                          {p.view_url ? (
                            <button
                              type="button"
                              onClick={() => setPreviewProof(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#111A2E] border border-slate-700 text-[11px] text-[#FDE68A] hover:border-[#F3BA2F]"
                            >
                              <Eye className="w-3 h-3" /> View
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-500">No file</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Developer fees table */}
          {subView === 'fees' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3">Network</th>
                    <th className="py-2.5 px-3 text-right">Gross / Fee (30%)</th>
                    <th className="py-2.5 px-3">Treasury</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {!data?.developerFees.length ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">No developer fees recorded yet.</td>
                    </tr>
                  ) : (
                    data.developerFees.map((df: any) => (
                      <tr key={df.id} className="hover:bg-[#111A2E]/50">
                        <td className="py-2.5 px-3">
                          <p className="text-white">{df.source_type}</p>
                          <p className="text-[10px] font-mono text-slate-500">{df.submission_id || df.source_id}</p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-200">{df.network_name}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <p className="text-[#F3BA2F]">
                            {df.fee_amount} {df.token_symbol}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            Gross: {df.gross_amount} ({df.fee_percent}%)
                          </p>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-slate-400">
                          {shortAddress(df.treasury_address || '') || '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">
                            {df.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      {/* Proof preview modal */}
      {previewProof && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewProof(null)}
        >
          <div
            className="bg-[#0D1424] border border-slate-700 rounded-xl max-w-2xl w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-white">Proof Inspection</p>
                <p className="text-[11px] font-mono text-slate-400">{previewProof.submission_id}</p>
              </div>
              <div className="flex items-center gap-2">
                {previewProof.view_url && (
                  <a
                    href={previewProof.view_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#111A2E] border border-slate-700 text-xs text-sky-400 hover:border-sky-500"
                  >
                    Open <ArrowUpRight className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewProof(null)}
                  className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {previewProof.view_url && (
              previewProof.mime_type?.startsWith('image/') ||
              previewProof.proof_type === 'screenshot' ||
              /\.(png|jpe?g|webp|gif)(\?|$)/i.test(previewProof.view_url) ? (
                <img
                  src={previewProof.view_url}
                  alt="Task proof screenshot"
                  className="w-full max-h-[65vh] object-contain rounded-lg bg-[#080E1A]"
                />
              ) : (
                <div className="p-4 rounded-lg bg-[#080E1A] text-xs text-slate-300 break-all">
                  {previewProof.note || previewProof.view_url}
                </div>
              )
            )}
            {previewProof.note && (
              <p className="text-xs text-slate-300 bg-[#080E1A] rounded-lg p-3">{previewProof.note}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
