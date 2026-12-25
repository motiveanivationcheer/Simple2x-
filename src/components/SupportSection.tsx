import React, { useState } from 'react';
import {
  Mail,
  ShieldCheck,
  ExternalLink,
  HelpCircle,
  ChevronDown,
  Wallet,
  Briefcase,
  ArrowUpRight,
  Coins,
  UserCheck,
  MessageSquarePlus,
  ArrowRight,
} from 'lucide-react';
import { CommunitySection, CommunityButtons, useCommunityUrls } from './CommunityLinks';

interface HelpTopic {
  id: string;
  title: string;
  icon: React.ReactNode;
  summary: string;
  steps: string[];
  actionHref: string;
  actionLabel: string;
}

const ASSISTANCE_TOPICS: HelpTopic[] = [
  {
    id: 'activation',
    title: 'Account Activation Assistance',
    icon: <UserCheck className="w-5 h-5 text-[#FDE68A]" />,
    summary: 'Activate your Earner or Employer account using the live NGN 5,000 BNB Smart Chain equivalent.',
    steps: [
      'Open the Activate Account page after signing in.',
      'Review your live local currency conversion and exact BNB amount.',
      'Pay via Wallet Balance or Connected BSC Wallet and confirm the 0x transaction hash.',
    ],
    actionHref: '/activate-account',
    actionLabel: 'Open Activation Page',
  },
  {
    id: 'payment',
    title: 'Payment & BNB Deposit Assistance',
    icon: <Wallet className="w-5 h-5 text-[#38BDF8]" />,
    summary: 'Verify incoming BNB Smart Chain Mainnet (Chain ID 56) transfers and check deposit confirmations.',
    steps: [
      'Confirm your wallet is switched to BNB Smart Chain Mainnet (Chain ID 56).',
      'Copy your transaction hash (0x...) from MetaMask, Trust Wallet, or BscScan.',
      'Submit the TxHash in your Wallet Ledger to credit 100% of verified BNB.',
    ],
    actionHref: '/wallet',
    actionLabel: 'Go to Wallet',
  },
  {
    id: 'tasks',
    title: 'Task Submission Assistance',
    icon: <Briefcase className="w-5 h-5 text-emerald-400" />,
    summary: 'Start funded tasks, attach clear screenshot evidence, and track Employer or Admin review.',
    steps: [
      'Select an active task in the Earner Dashboard and click Start Task.',
      'Upload clear JPG/PNG/WEBP evidence plus your proof notes or URL.',
      'Once approved, 100% of your displayed worker slot reward moves directly to Available Balance.',
    ],
    actionHref: '/earner/dashboard',
    actionLabel: 'Open Earner Dashboard',
  },
  {
    id: 'withdrawals',
    title: 'Withdrawal Assistance',
    icon: <ArrowUpRight className="w-5 h-5 text-amber-400" />,
    summary: 'Withdraw earned or available BNB to any valid BEP-20 0x address on BNB Smart Chain Mainnet.',
    steps: [
      'Enter your BSC 0x destination wallet address carefully before submitting.',
      'Review the transparent 30% withdrawal fee and net BNB payout shown in the form.',
      'Track pending requests in Wallet History; rejected withdrawals automatically restore BNB.',
    ],
    actionHref: '/wallet',
    actionLabel: 'Manage Withdrawals',
  },
  {
    id: 'marketplace',
    title: 'Marketplace & Coin Studio Assistance',
    icon: <Coins className="w-5 h-5 text-[#38BDF8]" />,
    summary: 'Trade verified BEP-20 tokens via PancakeSwap V2 or deploy custom BEP-20 smart contracts.',
    steps: [
      'Inspect token contract addresses and verification status before executing a buy or sell.',
      'Ensure you hold a small amount of native BNB for BSC Mainnet gas fees.',
      'Visit Coin Studio to prepare, pay deployment fees, and submit new BEP-20 contracts for listing.',
    ],
    actionHref: '/marketplace',
    actionLabel: 'Open Marketplace',
  },
];

const FAQ_ITEMS = [
  {
    q: 'How do I get fast help if my BNB deposit or activation is still pending?',
    a: 'Join our official Telegram or WhatsApp community using the buttons above and share your registered email address alongside your 0x BSC transaction hash (never share your private key or recovery phrase).',
  },
  {
    q: 'Does SIMPLE 2X deduct the 30% fee twice on task rewards?',
    a: 'No. Employers pay the 30% platform fee once when funding a task campaign, locking 70% into Task Escrow. When a submission is approved, the Earner receives 100% of their allocated worker escrow reward.',
  },
  {
    q: 'Can I switch between Earner and Employer accounts?',
    a: 'Each account is registered for a specific track (Earner or Employer) during sign-up so task creation and task completion permissions stay cleanly separated.',
  },
  {
    q: 'Which blockchain network should my wallet use?',
    a: 'All on-chain deposits, activations, BEP-20 trades, and withdrawals operate on BNB Smart Chain Mainnet (Chain ID 56).',
  },
  {
    q: 'What happens if an Admin rejects my withdrawal request?',
    a: 'If a withdrawal request is declined, 100% of the reserved BNB amount is automatically refunded to your available wallet balance.',
  },
];

export const SupportSection: React.FC = () => {
  const { telegramUrl, whatsappUrl } = useCommunityUrls();
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  return (
    <div className="space-y-8">
      {/* Request for Enquiries Ticket Portal CTA */}
      <section className="bg-[#0D1424] border border-[#2563EB]/45 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#2563EB]/15 border border-[#2563EB]/40 text-[#38BDF8] flex items-center justify-center shrink-0">
            <MessageSquarePlus className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-mono uppercase tracking-wider text-[#38BDF8]">Official Support Desk</p>
            <h2 className="text-lg font-bold text-white">REQUEST FOR ENQUIRIES</h2>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              Submit formal Payment, Task, Account Activation, Withdrawal, or Marketplace enquiries with optional
              screenshot attachments and track live admin status updates.
            </p>
          </div>
        </div>
        <a
          href="/request-for-enquiries"
          className="px-5 py-3 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap self-start md:self-auto transition-colors"
        >
          <span>Open Enquiry Desk</span>
          <ArrowRight className="w-4 h-4" />
        </a>
      </section>

      {/* Community Invitation Cards */}
      <CommunitySection />

      {/* Direct Community & Treasury Contact */}
      <section className="bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <h2 className="text-lg font-bold text-white">Direct Community &amp; Desk Contact</h2>
            <p className="text-xs text-slate-400 mt-1">
              Reach official community moderators on Telegram and WhatsApp or message the Treasury Desk directly.
            </p>
          </div>
          <CommunityButtons compact fullWidthMobile={false} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
            <Mail className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="text-sm font-semibold text-white">Account &amp; Treasury Desk</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Include your registered email address and BSC transaction hash (0x...) for payment or activation verification.
            </p>
            <div className="pt-1 flex flex-wrap gap-3 text-xs font-semibold">
              <a
                href="mailto:bunnysusanfabio@gmail.com?subject=SIMPLE%202X%20Support"
                className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
              >
                <span>Email Support</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#229ED9] hover:underline"
              >
                <span>Telegram</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#4ADE80] hover:underline"
              >
                <span>WhatsApp</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
            <ShieldCheck className="w-5 h-5 text-[#38BDF8]" />
            <h3 className="text-sm font-semibold text-white">Security Policy</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              SIMPLE 2X team members will never ask for your wallet seed phrase, private keys, or password.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#070B14] border border-slate-800 space-y-2">
            <HelpCircle className="w-5 h-5 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">On-Chain Block Explorer</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Verify live BNB confirmations, gas fees, and BEP-20 smart contracts on BscScan Mainnet (Chain ID 56).
            </p>
            <a
              href="https://bscscan.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FDE68A] hover:underline pt-1"
            >
              <span>Open BscScan.com</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </section>

      {/* Guided Assistance Categories */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-white">Platform Assistance Guides</h2>
          <p className="text-xs text-slate-400 mt-1">
            Step-by-step guidance for activation, BNB payments, task submissions, withdrawals, and Marketplace trades.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ASSISTANCE_TOPICS.map((topic) => (
            <div
              key={topic.id}
              className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-lg bg-[#070B14] border border-slate-800 flex items-center justify-center">
                  {topic.icon}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{topic.title}</h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{topic.summary}</p>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-slate-800/80">
                  {topic.steps.map((step, i) => (
                    <li key={i} className="leading-relaxed">
                      <span className="font-mono text-[#FDE68A] mr-1.5">{i + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <a
                href={topic.actionHref}
                className="text-xs font-semibold text-[#38BDF8] hover:underline inline-flex items-center gap-1"
              >
                <span>{topic.actionLabel}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* Frequently Asked Questions */}
      <section className="bg-[#0D1424] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-white">Frequently Asked Questions</h2>
          <p className="text-xs text-slate-400 mt-1">
            Common answers regarding account activation, escrow payouts, withdrawals, and community channels.
          </p>
        </div>

        <div className="divide-y divide-slate-800/80">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div key={item.q} className="py-3.5">
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-4 text-left text-sm font-semibold text-white hover:text-[#FDE68A] transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
                      isOpen ? 'rotate-180 text-[#FDE68A]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-2.5 pr-6">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
