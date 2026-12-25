import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useAuth } from '../context/AuthContext';
import { formatBnb, formatReceiptDate } from '../utils/format';
import { Printer, ExternalLink, ArrowLeft } from 'lucide-react';

const ReceiptInner: React.FC = () => {
  const { authFetch, firebaseUser, publicConfig } = useAuth();
  const [tx, setTx] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref') || params.get('reference') || params.get('id') || '';
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    authFetch('/api/wallet/transactions', { signal: controller.signal })
      .then((r) => r.json())
      .then((data) => {
        const list = data?.transactions || [];
        const match = ref
          ? list.find((t: any) => t.reference === ref || t.id === ref || t.tx_hash === ref)
          : list[0];
        setTx(match || null);
      })
      .catch(() => {
        setTx(null);
      })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, [firebaseUser, authFetch]);

  return (
    <div className="max-w-lg mx-auto py-4 space-y-4">
      <a href="/wallet" className="no-print inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Wallet
      </a>

      {loading ? (
        <div className="p-8 rounded-xl bg-[#0D1424] border border-slate-800 text-center text-sm text-slate-400">
          Loading receipt...
        </div>
      ) : !tx ? (
        <div className="p-8 rounded-xl bg-[#0D1424] border border-slate-800 text-center space-y-3">
          <p className="text-sm font-semibold text-white">No matching transaction receipt found.</p>
          <p className="text-xs text-slate-400">Sign in and select a transaction from your Wallet ledger.</p>
        </div>
      ) : (
        <div className="receipt-print-area bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
            <img
              src="/images/intercooler-emblem.jpg"
              alt="SIMPLE 2X"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/40"
            />
            <div>
              <h1 className="text-base font-bold text-white">SIMPLE 2X</h1>
              <p className="text-xs text-slate-400">Official BSC Mainnet Transaction Receipt</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Reference</span>
              <span className="font-mono text-white">{tx.reference}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Status</span>
              <span className="font-semibold text-emerald-400 capitalize">{tx.status}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Timestamp</span>
              <span className="tabular-nums text-slate-200">{formatReceiptDate(tx.completed_at || tx.created_at)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-800">
              <span className="text-slate-400">Gross Amount</span>
              <span className="font-mono tabular-nums text-white">{formatBnb(tx.gross_amount)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Platform Fee</span>
              <span className="font-mono tabular-nums text-amber-300">{formatBnb(tx.platform_fee)}</span>
            </div>
            <div className="flex justify-between font-bold">
              <span className="text-white">Net Amount</span>
              <span className="font-mono tabular-nums text-[#FDE68A]">{formatBnb(tx.net_amount)}</span>
            </div>
            {tx.tx_hash && (
              <div className="pt-2 border-t border-slate-800">
                <p className="text-slate-400 mb-1">Tx Hash</p>
                <p className="font-mono text-[11px] break-all text-slate-300">{tx.tx_hash}</p>
              </div>
            )}
          </div>

          <div className="no-print flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 py-2.5 px-4 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Receipt
            </button>
            {tx.tx_hash && (
              <a
                href={`${publicConfig.explorerUrl}/tx/${tx.tx_hash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 px-4 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View on BscScan
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const ReceiptPage: React.FC = () => (
  <AppShell activePath="/receipt">
    <ReceiptInner />
  </AppShell>
);
