import React, { useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  ShieldCheck,
  ShieldOff,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LocationVerifier } from './LocationVerifier';
import type {
  UserLocationPayload,
  UserLocationRecord,
  LocationUpdateHistoryRecord,
} from '../types';
import { formatReceiptDate } from '../utils/format';

export const LocationSettingsCard: React.FC = () => {
  const { firebaseUser, userProfile, authFetch } = useAuth();
  const [locRecord, setLocRecord] = useState<UserLocationRecord | null>(null);
  const [history, setHistory] = useState<LocationUpdateHistoryRecord[]>([]);
  const [retentionNotice, setRetentionNotice] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<UserLocationPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const loadMyLocation = useCallback(async () => {
    if (!firebaseUser) {
      setLoading(false);
      return;
    }
    try {
      const res = await authFetch(`/api/location/me?_=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setLocRecord(data.location || null);
        setHistory(Array.isArray(data.history) ? data.history : []);
        if (data.retentionPolicy?.notice) {
          setRetentionNotice(data.retentionPolicy.notice);
        }
      }
    } catch {
      // Keep UI interactive if initial load fails
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, authFetch]);

  useEffect(() => {
    loadMyLocation();
  }, [loadMyLocation]);

  const handleSaveLocation = async (payload: UserLocationPayload) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/location/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not update location.' });
      } else {
        setFeedback({
          ok: true,
          text: `Location updated (${data.location?.verification_status || payload.verification_status}).`,
        });
        setEditing(false);
        setPendingUpdate(null);
        await loadMyLocation();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not update location.' });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch('/api/location/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepRegion: false }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ ok: false, text: data?.error || 'Could not revoke location permission.' });
      } else {
        setFeedback({
          ok: true,
          text: data.message || 'Location permission revoked and stored GPS coordinates removed.',
        });
        setEditing(false);
        setPendingUpdate(null);
        await loadMyLocation();
      }
    } catch (err: any) {
      setFeedback({ ok: false, text: err?.message || 'Could not revoke location permission.' });
    } finally {
      setBusy(false);
    }
  };

  if (!firebaseUser) return null;

  const status = locRecord?.verification_status || 'Verification pending';
  const hasActiveGps =
    status === 'Verified GPS location' &&
    locRecord?.permission_status === 'granted' &&
    locRecord?.latitude !== null &&
    locRecord?.longitude !== null;

  return (
    <div className="bg-[#0D1424] border border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2563EB]/15 border border-[#2563EB]/40 flex items-center justify-center text-[#38BDF8] shrink-0">
            <MapPin className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Location Verification &amp; Privacy</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Update your verified region with fresh GPS permission or revoke access at any time.
            </p>
          </div>
        </div>

        <span
          className={`px-3 py-1.5 rounded-lg text-xs font-bold border self-start sm:self-auto ${
            status === 'Verified GPS location'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : status === 'Manually provided location'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : status === 'Permission denied'
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              : 'bg-slate-800 border-slate-700 text-slate-300'
          }`}
        >
          {status}
        </span>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-400 py-2">Loading your location verification status...</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs bg-[#070B14] border border-slate-800/80 rounded-lg p-4">
          <div>
            <p className="text-slate-400 text-[11px]">Country</p>
            <p className="font-semibold text-white mt-0.5">{locRecord?.country || 'Not provided'}</p>
          </div>
          <div>
            <p className="text-slate-400 text-[11px]">State / Region</p>
            <p className="font-semibold text-white mt-0.5">{locRecord?.state || 'Not provided'}</p>
          </div>
          <div>
            <p className="text-slate-400 text-[11px]">City</p>
            <p className="font-semibold text-white mt-0.5">{locRecord?.city || 'Not provided'}</p>
          </div>
          <div>
            <p className="text-slate-400 text-[11px]">Permission Status</p>
            <p className="font-mono text-[#FDE68A] mt-0.5">{locRecord?.permission_status || 'pending'}</p>
          </div>

          {hasActiveGps && (
            <>
              <div>
                <p className="text-slate-400 text-[11px]">Shared Coordinates</p>
                <p className="font-mono text-emerald-300 mt-0.5">
                  {Number(locRecord?.latitude).toFixed(5)}, {Number(locRecord?.longitude).toFixed(5)}
                </p>
              </div>
              <div>
                <p className="text-slate-400 text-[11px]">Accuracy</p>
                <p className="font-mono text-white mt-0.5">
                  {locRecord?.accuracy !== null && locRecord?.accuracy !== undefined
                    ? `±${Math.round(Number(locRecord.accuracy))} m`
                    : 'GPS'}
                </p>
              </div>
            </>
          )}

          <div>
            <p className="text-slate-400 text-[11px]">Last Updated</p>
            <p className="text-slate-200 mt-0.5">
              {locRecord?.updated_at ? formatReceiptDate(locRecord.updated_at) : '—'}
            </p>
          </div>
          <div>
            <p className="text-slate-400 text-[11px]">Retention Expiry</p>
            <p className="text-slate-300 mt-0.5">
              {locRecord?.retention_expires_at
                ? formatReceiptDate(locRecord.retention_expires_at)
                : 'No GPS coordinates retained'}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => setEditing((v) => !v)}
          className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-2"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{editing ? 'Close Location Updater' : 'Update Location'}</span>
        </button>

        {(hasActiveGps || locRecord?.permission_status === 'granted') && (
          <button
            type="button"
            disabled={busy}
            onClick={handleRevoke}
            className="px-4 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-bold inline-flex items-center gap-2"
          >
            <ShieldOff className="w-3.5 h-3.5" />
            <span>Revoke Location Permission</span>
          </button>
        )}
      </div>

      {editing && (
        <div className="space-y-3 pt-2">
          <LocationVerifier
            value={pendingUpdate}
            onChange={(val) => {
              setPendingUpdate(val);
              if (val) {
                handleSaveLocation(val);
              }
            }}
            defaultCountryCode={userProfile?.country || 'NG'}
            compact
            title="UPDATE YOUR VERIFIED LOCATION"
          />
          <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>
              Updating via GPS requires fresh browser geolocation permission and replaces your previous verified location record.
            </span>
          </p>
        </div>
      )}

      {retentionNotice && (
        <p className="text-[11px] text-slate-400 leading-relaxed border-t border-slate-800/80 pt-3">
          {retentionNotice}
        </p>
      )}

      {history.length > 0 && (
        <div className="space-y-2 border-t border-slate-800/80 pt-3">
          <p className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>Recent Location Verification History</span>
          </p>
          <div className="divide-y divide-slate-800/70 text-xs">
            {history.slice(0, 5).map((item) => (
              <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-slate-200">{item.verification_status}</p>
                  <p className="text-[11px] text-slate-400">
                    {[item.city, item.state, item.country].filter(Boolean).join(', ') || 'No coordinates stored'} ·{' '}
                    <span className="font-mono">{item.action}</span>
                  </p>
                </div>
                <span className="text-[11px] text-slate-400 whitespace-nowrap">
                  {formatReceiptDate(item.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
