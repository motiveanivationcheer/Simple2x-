import React from 'react';
import { AppShell } from '../components/AppShell';
import { SupportSection } from '../components/SupportSection';

export const ChatPage: React.FC = () => {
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
            Official community channels, frequently asked questions, and BNB Smart Chain Mainnet assistance for SIMPLE 2X.
          </p>
        </div>
        <SupportSection />
      </div>
    </AppShell>
  );
};
