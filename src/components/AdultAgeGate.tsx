import React, { useState } from 'react';
import { ShieldAlert, Lock, CheckCircle2, ArrowLeft } from 'lucide-react';

interface AdultAgeGateProps {
  onConfirm: () => void;
}

export const ADULT_GATE_STORAGE_KEY = 'intercooler_ilovesexxx_18plus_ack';

export const AdultAgeGate: React.FC<AdultAgeGateProps> = ({ onConfirm }) => {
  const [checkedAge, setCheckedAge] = useState(false);
  const [checkedConsent, setCheckedConsent] = useState(false);

  const handleProceed = () => {
    if (!checkedAge || !checkedConsent) return;
    try {
      sessionStorage.setItem(ADULT_GATE_STORAGE_KEY, '1');
      localStorage.setItem(ADULT_GATE_STORAGE_KEY, '1');
    } catch {}
    onConfirm();
  };

  return (
    <div className="max-w-xl mx-auto my-8 bg-[#0D1424] border border-[#D4AF37]/40 rounded-2xl p-6 sm:p-8 space-y-6">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[#FDE68A] flex items-center justify-center shrink-0">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">
            Strict 18+ Compliance Gate
          </p>
          <h1 className="text-2xl font-bold text-white">I LOVE SEXXX — Adult Marketplace</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            Access to this category is restricted exclusively to consenting adults aged 18 years or older (or the age of majority in your jurisdiction).
          </p>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2 text-xs text-slate-300 leading-relaxed">
        <p className="font-semibold text-white flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#38BDF8]" />
          <span>Verified Compliance &amp; Protected Streaming Standards</span>
        </p>
        <p>
          Every creator listed in <strong className="text-white">I LOVE SEXXX</strong> passes Admin KYC verification, performer 18+ age verification, documented consent &amp; ownership proof, and pre-publication moderation. Videos stream privately over encrypted access-controlled channels.
        </p>
      </div>

      <div className="space-y-3 text-xs text-slate-200">
        <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg bg-[#070B14] border border-slate-800 hover:border-slate-700">
          <input
            type="checkbox"
            checked={checkedAge}
            onChange={(e) => setCheckedAge(e.target.checked)}
            className="mt-0.5 rounded border-slate-700 bg-[#0D1424] text-[#D4AF37]"
          />
          <span>
            I confirm that I am at least <strong>18 years of age</strong> and legally permitted to view adult content in my country or jurisdiction.
          </span>
        </label>

        <label className="flex items-start gap-3 cursor-pointer p-3 rounded-lg bg-[#070B14] border border-slate-800 hover:border-slate-700">
          <input
            type="checkbox"
            checked={checkedConsent}
            onChange={(e) => setCheckedConsent(e.target.checked)}
            className="mt-0.5 rounded border-slate-700 bg-[#0D1424] text-[#D4AF37]"
          />
          <span>
            I agree not to redistribute, record, screen-capture, or share unlocked streams, and I understand violations result in permanent access revocation.
          </span>
        </label>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
        <button
          type="button"
          disabled={!checkedAge || !checkedConsent}
          onClick={handleProceed}
          className="w-full sm:flex-1 py-3 px-5 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] disabled:opacity-40 text-[#070B14] text-sm font-bold inline-flex items-center justify-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Enter I LOVE SEXXX (18+)</span>
        </button>
        <a
          href="/marketplace"
          className="w-full sm:w-auto py-3 px-5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Exit Marketplace</span>
        </a>
      </div>
    </div>
  );
};
