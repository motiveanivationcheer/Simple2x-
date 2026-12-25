import React from 'react';
import { AppShell } from '../components/AppShell';
import { SupportSection } from '../components/SupportSection';

export const SupportPage: React.FC = () => {
  return (
    <AppShell activePath="/support">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="border-b border-slate-800/80 pb-5 space-y-2">
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">
            Member Help Center
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
            Contact &amp; Support Center
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Get real-time assistance from the SIMPLE 2X community on Telegram and WhatsApp, review step-by-step guides, and resolve activation, payment, task, withdrawal, or Marketplace issues.
          </p>
        </div>
        <SupportSection />
      </div>
    </AppShell>
  );
};
