import React from 'react';
import { ExternalLink, HelpCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSafeCommunityHref } from '../utils/communityLinks';

export const TelegramIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M21.93 3.47a1.15 1.15 0 0 0-1.18-.2L2.64 10.35a1.15 1.15 0 0 0 .06 2.16l4.64 1.54 1.8 5.65a1 1 0 0 0 1.66.43l2.63-2.55 4.74 3.49a1.15 1.15 0 0 0 1.8-.68l2.9-15.65a1.15 1.15 0 0 0-.94-1.27ZM9.93 14.37l-.38 3.63-1.27-3.98 9.9-6.25-8.25 6.6Z" />
  </svg>
);

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M12.04 2C6.53 2 2.05 6.48 2.05 11.99c0 1.76.46 3.48 1.34 5L2 22l5.14-1.35a9.95 9.95 0 0 0 4.9 1.28h.01c5.51 0 9.99-4.48 9.99-9.99A9.93 9.93 0 0 0 12.04 2Zm5.82 14.13c-.25.7-1.44 1.34-2 1.42-.51.08-1.16.11-1.88-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5.01-4.38-5.16-4.58-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.61-.38.81-.38.2 0 .41 0 .59.01.19.01.44-.07.69.53.25.61.86 2.1.94 2.25.08.15.13.33.03.53-.1.2-.15.33-.3.51-.15.18-.32.4-.45.54-.15.15-.31.31-.13.61.18.3.79 1.3 1.7 2.11 1.17 1.04 2.16 1.36 2.46 1.51.3.15.48.13.66-.08.18-.2.76-.88.96-1.18.2-.3.41-.25.68-.15.28.1 1.76.83 2.06.98.3.15.5.23.58.35.07.13.07.73-.18 1.43Z" />
  </svg>
);

export function useCommunityUrls() {
  const { publicConfig } = useAuth();
  return {
    telegramUrl: getSafeCommunityHref(publicConfig?.telegramCommunityUrl, 'telegram'),
    whatsappUrl: getSafeCommunityHref(publicConfig?.whatsappCommunityUrl, 'whatsapp'),
  };
}

interface CommunityButtonsProps {
  compact?: boolean;
  fullWidthMobile?: boolean;
  className?: string;
}

export const CommunityButtons: React.FC<CommunityButtonsProps> = ({
  compact = false,
  fullWidthMobile = true,
  className = '',
}) => {
  const { telegramUrl, whatsappUrl } = useCommunityUrls();
  const sizing = compact
    ? 'px-3.5 py-2 text-xs min-h-[40px]'
    : 'px-4 py-2.5 text-xs sm:text-sm min-h-[44px]';
  const widthCls = fullWidthMobile ? 'w-full sm:w-auto' : '';

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <a
        href={telegramUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`${widthCls} ${sizing} rounded-lg bg-[#229ED9] hover:bg-[#1B8BC2] text-white font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]`}
      >
        <TelegramIcon className="w-4 h-4 shrink-0" />
        <span>JOIN OUR TELEGRAM COMMUNITY</span>
        <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
      </a>
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`${widthCls} ${sizing} rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80]`}
      >
        <WhatsAppIcon className="w-4 h-4 shrink-0" />
        <span>JOIN OUR WHATSAPP COMMUNITY</span>
        <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" />
      </a>
    </div>
  );
};

interface CommunityActionStripProps {
  title?: string;
  subtitle?: string;
  showSupportLink?: boolean;
}

export const CommunityActionStrip: React.FC<CommunityActionStripProps> = ({
  title = 'SIMPLE 2X Community',
  subtitle = 'Join official member groups for platform alerts, task updates, and direct peer assistance.',
  showSupportLink = true,
}) => {
  return (
    <section className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="space-y-1 max-w-xl">
        <h2 className="text-sm sm:text-base font-bold text-white">{title}</h2>
        <p className="text-xs text-slate-400 leading-relaxed">{subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <CommunityButtons compact fullWidthMobile={false} />
        {showSupportLink && (
          <a
            href="/support"
            className="px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5 text-[#FDE68A]" />
            <span>Contact &amp; Support</span>
          </a>
        )}
      </div>
    </section>
  );
};

export const CommunitySection: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { telegramUrl, whatsappUrl } = useCommunityUrls();

  return (
    <section
      id="join-our-community"
      className={`bg-[#0D1424] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 ${className}`}
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-5">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FDE68A]">
            Official Member Channels
          </p>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            JOIN OUR COMMUNITY
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Connect with other SIMPLE 2X members, receive updates, get assistance, share experiences and stay informed.
          </p>
        </div>
        <a
          href="/support"
          className="px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-2 whitespace-nowrap self-start md:self-auto transition-colors"
        >
          <HelpCircle className="w-4 h-4 text-[#FDE68A]" />
          <span>Contact &amp; Support Center</span>
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* CARD 1: TELEGRAM COMMUNITY */}
        <div className="bg-[#070B14] border border-[#229ED9]/35 hover:border-[#229ED9]/75 rounded-xl p-6 flex flex-col justify-between gap-6 transition-colors">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="w-12 h-12 rounded-xl bg-[#229ED9]/15 border border-[#229ED9]/40 flex items-center justify-center text-[#38BDF8]">
                <TelegramIcon className="w-6 h-6" />
              </div>
              <span className="text-xs font-mono text-[#38BDF8]">Android · iPhone · Desktop</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-extrabold tracking-tight text-white">TELEGRAM COMMUNITY</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Join our Telegram community for announcements, updates and platform discussions.
              </p>
            </div>
          </div>

          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 px-5 min-h-[46px] rounded-xl bg-[#229ED9] hover:bg-[#1B8BC2] text-white text-sm font-extrabold tracking-wide inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <TelegramIcon className="w-5 h-5 shrink-0" />
            <span>JOIN TELEGRAM</span>
            <ExternalLink className="w-4 h-4 opacity-85 shrink-0" />
          </a>
        </div>

        {/* CARD 2: WHATSAPP COMMUNITY */}
        <div className="bg-[#070B14] border border-[#25D366]/35 hover:border-[#25D366]/75 rounded-xl p-6 flex flex-col justify-between gap-6 transition-colors">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="w-12 h-12 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 flex items-center justify-center text-[#4ADE80]">
                <WhatsAppIcon className="w-6 h-6" />
              </div>
              <span className="text-xs font-mono text-[#4ADE80]">Mobile · WhatsApp Web</span>
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-extrabold tracking-tight text-white">WHATSAPP COMMUNITY</h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Join our WhatsApp community to connect with other members and receive platform updates.
              </p>
            </div>
          </div>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-3.5 px-5 min-h-[46px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-sm font-extrabold tracking-wide inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80]"
          >
            <WhatsAppIcon className="w-5 h-5 shrink-0" />
            <span>JOIN WHATSAPP</span>
            <ExternalLink className="w-4 h-4 opacity-85 shrink-0" />
          </a>
        </div>
      </div>
    </section>
  );
};
