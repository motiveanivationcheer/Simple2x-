import React from 'react';
import { X, Printer, ExternalLink, CheckCircle2 } from 'lucide-react';
import { formatBnb, formatReceiptDate } from '../utils/format';

export interface ReceiptData {
  id: string;
  reference: string;
  tx_hash?: string | null;
  transaction_type: string;
  gross_amount: number;
  platform_fee: number;
  net_amount: number;
  status: string;
  description?: string;
  created_at?: string;
  completed_at?: string | null;
}

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  explorerUrl?: string;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt,
  explorerUrl = 'https://bscscan.com',
  onClose,
}) => {
  if (!receipt) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="receipt-print-area w-full max-w-md bg-[#0D1424] border border-slate-800 rounded-xl p-6 space-y-5 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img
              src="/images/intercooler-emblem.jpg"
              alt="SIMPLE 2X"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/40"
            />
            <div>
              <h3 className="text-sm font-bold text-white">SIMPLE 2X</h3>
              <p className="text-xs text-slate-400">BNB Smart Chain Transaction Receipt</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="no-print p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Status</span>
            <span className="font-semibold text-emerald-400 flex items-center gap-1 capitalize">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {receipt.status}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Type</span>
            <span className="font-semibold text-slate-200 capitalize">
              {String(receipt.transaction_type || '').replace(/_/g, ' ')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Reference</span>
            <span className="font-mono text-slate-200">{receipt.reference}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Date</span>
            <span className="tabular-nums text-slate-200">{formatReceiptDate(receipt.completed_at || receipt.created_at)}</span>
          </div>
          <div className="border-t border-slate-800 pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Gross Amount</span>
              <span className="font-mono tabular-nums font-semibold text-white">{formatBnb(receipt.gross_amount)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Platform Fee</span>
              <span className="font-mono tabular-nums text-amber-300">{formatBnb(receipt.platform_fee)}</span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
              <span className="font-semibold text-white">Net Settled</span>
              <span className="font-mono tabular-nums text-sm font-bold text-[#FDE68A]">
                {formatBnb(receipt.net_amount)}
              </span>
            </div>
          </div>

          {receipt.tx_hash && (
            <div className="pt-2 border-t border-slate-800 space-y-1">
              <p className="text-slate-400">BSC Transaction Hash</p>
              <p className="font-mono text-[11px] text-slate-300 break-all">{receipt.tx_hash}</p>
            </div>
          )}

          {receipt.description && (
            <div className="pt-2 border-t border-slate-800">
              <p className="text-slate-400 mb-1">Details</p>
              <p className="text-slate-200 leading-relaxed">{receipt.description}</p>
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
          {receipt.tx_hash && (
            <a
              href={`${explorerUrl}/tx/${receipt.tx_hash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 py-2.5 px-4 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              BscScan
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
