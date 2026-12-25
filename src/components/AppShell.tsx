import React from 'react';
import { AuthProvider } from '../context/AuthContext';
import { Navbar } from './Navbar';
import { CommunityButtons } from './CommunityLinks';
import { FloatingCommunityButton } from './FloatingCommunityButton';
import { GmpQuotaBanner } from './GmpQuotaBanner';
import { ErrorBoundary } from './ErrorBoundary';

interface AppShellProps {
  activePath?: string;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ activePath, children }) => {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <div className="min-h-screen w-full min-w-0 flex flex-col bg-[#070B14] text-slate-100">
          <GmpQuotaBanner />
          <Navbar activePath={activePath} />
          <main className="flex-1 w-full min-w-0 max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
            {children}
          </main>
        <footer className="border-t border-slate-800/80 bg-[#070B14] py-8">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-800/70">
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-white">JOIN OUR COMMUNITY</p>
                <p className="text-xs text-slate-400">
                  Connect with SIMPLE 2X members for announcements, support, and discussions.
                </p>
              </div>
              <CommunityButtons compact fullWidthMobile={false} />
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-200">SIMPLE 2X</span>
                <span aria-hidden="true">·</span>
                <span>Multichain Web3 Marketplace &amp; Trading (BSC, ETH, Polygon, Base, Arbitrum, Optimism, Avalanche, Solana)</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-5">
                <a href="/trade" className="hover:text-[#FDE68A] font-semibold transition-colors">
                  Trade
                </a>
                <a href="/earner/dashboard" className="hover:text-white transition-colors">
                  Earners
                </a>
                <a href="/employer/dashboard" className="hover:text-white transition-colors">
                  Employers
                </a>
                <a href="/marketplace" className="hover:text-white transition-colors">
                  Marketplace
                </a>
                <a href="/i-love-sexxx" className="hover:text-[#FDE68A] transition-colors">
                  I LOVE SEXXX (18+)
                </a>
                <a href="/video-seller" className="hover:text-white transition-colors">
                  Seller Portal
                </a>
                <a href="/create-coin" className="hover:text-white transition-colors">
                  Create Coin
                </a>
                <a href="/wallet" className="hover:text-white transition-colors">
                  Wallet
                </a>
                <a href="/request-for-enquiries" className="hover:text-[#38BDF8] font-semibold transition-colors">
                  Request for Enquiries
                </a>
                <a href="/support" className="hover:text-white text-[#FDE68A] font-semibold transition-colors">
                  Contact &amp; Support
                </a>
              </div>
            </div>
          </div>
        </footer>
          <FloatingCommunityButton />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
};
