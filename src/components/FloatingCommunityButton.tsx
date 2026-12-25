import React, { useState, useEffect, useRef } from 'react';
import { MessageCircle, X, ExternalLink, HelpCircle } from 'lucide-react';
import { TelegramIcon, WhatsAppIcon, useCommunityUrls } from './CommunityLinks';

export const FloatingCommunityButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const { telegramUrl, whatsappUrl } = useCommunityUrls();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  return (
    <div ref={containerRef} className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 flex flex-col items-end gap-2.5">
      {open && (
        <div
          role="dialog"
          aria-label="Join our community"
          className="w-72 bg-[#0D1424] border border-slate-700 rounded-2xl p-4 shadow-2xl space-y-3"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2.5">
            <div>
              <h3 className="text-xs font-extrabold tracking-wide text-white">JOIN OUR COMMUNITY</h3>
              <p className="text-[11px] text-slate-400">Official SIMPLE 2X channels</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close community menu"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2.5">
            <a
              href={telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 min-h-[44px] rounded-xl bg-[#229ED9] hover:bg-[#1B8BC2] text-white text-xs font-extrabold tracking-wide inline-flex items-center justify-between transition-colors whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-2">
                <TelegramIcon className="w-4 h-4 shrink-0" />
                <span>TELEGRAM</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 opacity-85 shrink-0" />
            </a>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 px-4 min-h-[44px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold tracking-wide inline-flex items-center justify-between transition-colors whitespace-nowrap"
            >
              <span className="inline-flex items-center gap-2">
                <WhatsAppIcon className="w-4 h-4 shrink-0" />
                <span>WHATSAPP</span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 opacity-85 shrink-0" />
            </a>
          </div>

          <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Need help?</span>
            <a
              href="/support"
              className="text-[#FDE68A] hover:underline font-semibold inline-flex items-center gap-1"
            >
              <HelpCircle className="w-3 h-3" />
              <span>Contact &amp; Support</span>
            </a>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Toggle community invitation menu"
        className="h-11 px-4 rounded-full bg-[#0D1424] hover:bg-[#111A2E] border border-[#D4AF37]/60 text-white shadow-xl flex items-center gap-2 text-xs font-bold transition-transform active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
      >
        {open ? (
          <>
            <X className="w-4 h-4 text-[#FDE68A]" />
            <span>Close</span>
          </>
        ) : (
          <>
            <MessageCircle className="w-4 h-4 text-[#38BDF8]" />
            <span className="whitespace-nowrap">Community</span>
          </>
        )}
      </button>
    </div>
  );
};
