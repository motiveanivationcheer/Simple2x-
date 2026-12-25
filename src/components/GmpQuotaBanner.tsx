import React, { useEffect, useState } from 'react';
import { AlertTriangle, ExternalLink, X } from 'lucide-react';
import {
  GMP_QUOTA_EVENT,
  GMP_QUOTA_DOCS_URL,
  installGmpQuotaDefenseListeners,
} from '../utils/mapsConfig';

export const GmpQuotaBanner: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(false);

  useEffect(() => {
    installGmpQuotaDefenseListeners();
    if ((window as any).__GMP_QUOTA_EXCEEDED__) {
      setVisible(true);
    }
    const onQuota = () => setVisible(true);
    window.addEventListener(GMP_QUOTA_EVENT, onQuota);
    return () => window.removeEventListener(GMP_QUOTA_EVENT, onQuota);
  }, []);

  if (!visible) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 w-full bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs sm:text-sm"
    >
      <div className="max-w-[1320px] mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <p className="font-medium leading-snug">
            Google Maps demo key quota limit reached (100 daily requests). You can still use manual Country/State/City verification, or review quota options in{' '}
            <a
              href={GMP_QUOTA_DOCS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-bold text-amber-950 inline-flex items-center gap-1 hover:text-amber-800"
            >
              <span>AI Studio Google Maps Quota Guide</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label="Dismiss Google Maps quota notice"
          className="p-1 rounded hover:bg-amber-200/70 text-amber-900 shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
