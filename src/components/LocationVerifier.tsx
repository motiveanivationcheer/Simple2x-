import React, { useState, useEffect } from 'react';
import {
  MapPin,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Navigation,
  RefreshCw,
  Edit3,
  Clock,
} from 'lucide-react';
import type { UserLocationPayload, LocationVerificationStatus } from '../types';
import { COUNTRY_OPTIONS, findCountryOption } from '../utils/countries';
import { dispatchGmpQuotaExceeded } from '../utils/mapsConfig';
import { fetchWithTimeout } from '../utils/http';

interface LocationVerifierProps {
  value: UserLocationPayload | null;
  onChange: (next: UserLocationPayload | null) => void;
  defaultCountryCode?: string;
  onCountryDetected?: (countryCode: string) => void;
  compact?: boolean;
  title?: string;
}

export const LocationVerifier: React.FC<LocationVerifierProps> = ({
  value,
  onChange,
  defaultCountryCode = 'NG',
  onCountryDetected,
  compact = false,
  title = 'VERIFY YOUR LOCATION',
}) => {
  const [locating, setLocating] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(
    value?.permission_status === 'Permission denied' || value?.permission_status === 'revoked'
  );
  const [manualMode, setManualMode] = useState(
    value?.verification_method === 'manual_entry'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Pending unconfirmed GPS candidate for user confirmation step
  const [pendingCandidate, setPendingCandidate] = useState<UserLocationPayload | null>(null);

  // Manual entry inputs (never fabricated coordinates)
  const initialCountry = findCountryOption(defaultCountryCode);
  const [manualCountry, setManualCountry] = useState(
    value?.country || initialCountry.name
  );
  const [manualState, setManualState] = useState(value?.state || '');
  const [manualCity, setManualCity] = useState(value?.city || '');

  useEffect(() => {
    if (!value && !manualMode && !pendingCandidate) {
      const opt = findCountryOption(defaultCountryCode);
      setManualCountry(opt.name);
    }
  }, [defaultCountryCode, value, manualMode, pendingCandidate]);

  const handleRequestGps = () => {
    setErrorMsg(null);
    setPermissionDenied(false);

    if (typeof window === 'undefined' || !navigator.geolocation) {
      setPermissionDenied(true);
      setManualMode(true);
      setErrorMsg(
        'Browser geolocation is unavailable on this device. Please enter your Country, State or Region, and City manually.'
      );
      onChange({
        country: manualCountry.trim(),
        country_code: findCountryOption(manualCountry).code,
        state: manualState.trim(),
        city: manualCity.trim(),
        latitude: null,
        longitude: null,
        accuracy: null,
        permission_status: 'Permission denied',
        verification_status: 'Permission denied',
        verification_method: 'manual_entry',
        consent_granted: false,
      });
      return;
    }

    setLocating(true);
    let geoSettled = false;
    const fallbackTimer = window.setTimeout(() => {
      if (geoSettled) return;
      geoSettled = true;
      setLocating(false);
      setPermissionDenied(true);
      setManualMode(true);
      setPendingCandidate(null);
      setErrorMsg(
        'Location lookup timed out. Retry location access or enter your Country, State or Region, and City manually.'
      );
      onChange(null);
    }, 16500);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (geoSettled) return;
        geoSettled = true;
        window.clearTimeout(fallbackTimer);

        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Number.isFinite(pos.coords.accuracy)
          ? Math.round(pos.coords.accuracy * 100) / 100
          : null;
        const capturedAt = new Date(pos.timestamp || Date.now()).toISOString();

        try {
          const res = await fetchWithTimeout(
            '/api/location/reverse-geocode',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ latitude: lat, longitude: lng, accuracy: acc }),
            },
            12000
          );
          const data = await res.json().catch(() => ({}));

          if (res.status === 429 || data?.code === 'RESOURCE_EXHAUSTED') {
            dispatchGmpQuotaExceeded();
          }

          if (!res.ok || !data?.success || !data?.location) {
            // Coordinates retrieved with user consent, allow confirming coordinates or editing city/state manually
            const fallbackOpt = findCountryOption(defaultCountryCode);
            setPendingCandidate({
              country: fallbackOpt.name,
              country_code: fallbackOpt.code,
              state: '',
              city: '',
              formatted_address: `GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
              latitude: Math.round(lat * 1e6) / 1e6,
              longitude: Math.round(lng * 1e6) / 1e6,
              accuracy: acc,
              permission_status: 'granted',
              verification_status: 'Verified GPS location',
              verification_method: 'browser_gps',
              verified_at: capturedAt,
              consent_granted: true,
            });
            setManualCountry(fallbackOpt.name);
            setErrorMsg(
              data?.error ||
                'Coordinates captured. Confirm or complete your State and City details below.'
            );
            setLocating(false);
            return;
          }

          const resolvedLoc = data.location;
          const candidate: UserLocationPayload = {
            country: resolvedLoc.country || '',
            country_code: resolvedLoc.country_code || '',
            state: resolvedLoc.state || '',
            city: resolvedLoc.city || '',
            formatted_address: resolvedLoc.formatted_address || '',
            place_id: resolvedLoc.place_id || null,
            latitude: Number(resolvedLoc.latitude),
            longitude: Number(resolvedLoc.longitude),
            accuracy: acc,
            permission_status: 'granted',
            verification_status: 'Verified GPS location',
            verification_method: 'browser_gps',
            verified_at: resolvedLoc.verified_at || capturedAt,
            consent_granted: true,
          };

          setPendingCandidate(candidate);
          setManualMode(false);
          setPermissionDenied(false);
          setLocating(false);
        } catch {
          setErrorMsg(
            'Could not reach location verification service. Please try again or enter your location manually.'
          );
          setManualMode(true);
          setLocating(false);
        }
      },
      (geoErr) => {
        if (geoSettled) return;
        geoSettled = true;
        window.clearTimeout(fallbackTimer);
        setLocating(false);
        const denied = geoErr?.code === 1;
        setPermissionDenied(true);
        setManualMode(true);
        setPendingCandidate(null);
        setErrorMsg(
          denied
            ? 'Location access was denied. You can continue registration by entering your Country, State or Region, and City manually below.'
            : geoErr?.code === 3
            ? 'Location lookup timed out. Retry location access or enter your Country, State or Region, and City manually.'
            : 'Device location could not be retrieved. Please enter your Country, State or Region, and City manually.'
        );
        onChange(null);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const handleConfirmGpsCandidate = () => {
    if (!pendingCandidate) return;
    if (!pendingCandidate.country?.trim() || !pendingCandidate.city?.trim()) {
      setErrorMsg('Please confirm your Country and City before proceeding.');
      return;
    }
    const matched = findCountryOption(pendingCandidate.country_code || pendingCandidate.country);
    const finalized: UserLocationPayload = {
      ...pendingCandidate,
      country: pendingCandidate.country.trim(),
      country_code: (pendingCandidate.country_code || matched.code || '').toUpperCase(),
      state: (pendingCandidate.state || pendingCandidate.city).trim(),
      city: pendingCandidate.city.trim(),
      permission_status: 'granted',
      verification_status: 'Verified GPS location',
      verification_method: 'browser_gps',
      consent_granted: true,
    };
    onChange(finalized);
    setPendingCandidate(null);
    setErrorMsg(null);
    if (onCountryDetected && matched) {
      onCountryDetected(matched.code);
    }
  };

  const handleConfirmManual = () => {
    setErrorMsg(null);
    if (!manualCountry.trim() || !manualState.trim() || !manualCity.trim()) {
      setErrorMsg('Enter your Country, State or Region, and City to continue.');
      return;
    }
    const matched = findCountryOption(manualCountry);
    const manualPayload: UserLocationPayload = {
      country: manualCountry.trim(),
      country_code: matched.name.toLowerCase() === manualCountry.trim().toLowerCase() ? matched.code : '',
      state: manualState.trim(),
      city: manualCity.trim(),
      formatted_address: `${manualCity.trim()}, ${manualState.trim()}, ${manualCountry.trim()}`,
      latitude: null,
      longitude: null,
      accuracy: null,
      permission_status: 'Permission denied',
      verification_status: 'Manually provided location',
      verification_method: 'manual_entry',
      verified_at: new Date().toISOString(),
      consent_granted: false,
    };
    onChange(manualPayload);
    setPendingCandidate(null);
    if (onCountryDetected && matched.name.toLowerCase() === manualCountry.trim().toLowerCase()) {
      onCountryDetected(matched.code);
    }
  };

  const currentStatus: LocationVerificationStatus = value
    ? value.verification_status
    : permissionDenied
    ? 'Permission denied'
    : 'Verification pending';

  return (
    <section
      aria-labelledby="verify-location-heading"
      className={`rounded-xl border border-slate-800 bg-[#0D1424] ${compact ? 'p-4' : 'p-5'} space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB]/15 border border-[#2563EB]/40 flex items-center justify-center text-[#38BDF8] shrink-0 mt-0.5">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h3 id="verify-location-heading" className="text-xs sm:text-sm font-extrabold tracking-wide text-white uppercase">
              {title}
            </h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Allow location access to help us verify your country and improve account security.
            </p>
          </div>
        </div>

        <span
          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border whitespace-nowrap ${
            currentStatus === 'Verified GPS location'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : currentStatus === 'Manually provided location'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : currentStatus === 'Permission denied'
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              : 'bg-slate-800/80 border-slate-700 text-slate-300'
          }`}
        >
          {currentStatus}
        </span>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-100 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Confirmed Location Preview */}
      {value && !pendingCandidate && (
        <div className="p-3.5 rounded-lg bg-[#070B14] border border-emerald-500/35 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {value.verification_status === 'Verified GPS location'
                  ? 'Verified GPS Location Confirmed'
                  : 'Manual Location Saved'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleRequestGps}
              className="text-[11px] text-[#38BDF8] hover:underline font-semibold inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Re-verify GPS</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div>
              <p className="text-[10px] text-slate-400">Country</p>
              <p className="font-semibold text-white">{value.country || '—'}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400">State / Region</p>
              <p className="font-semibold text-white">{value.state || '—'}</p>
            </div>
            <div>
              <p className="text-[10px] text-slate-400">City</p>
              <p className="font-semibold text-white">{value.city || '—'}</p>
            </div>
            {value.latitude !== null && value.longitude !== null && (
              <>
                <div>
                  <p className="text-[10px] text-slate-400">Coordinates</p>
                  <p className="font-mono text-[11px] text-[#FDE68A]">
                    {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Location Accuracy</p>
                  <p className="font-mono text-[11px] text-slate-200">
                    {value.accuracy !== null ? `±${Math.round(value.accuracy)} m` : 'Standard GPS'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Verified At</p>
                  <p className="font-mono text-[11px] text-slate-300">
                    {value.verified_at ? new Date(value.verified_at).toLocaleString() : 'Just now'}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Pending Reverse-Geocoded Candidate Confirmation Step */}
      {pendingCandidate && (
        <div className="p-4 rounded-lg bg-[#070B14] border border-[#D4AF37]/50 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#FDE68A] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Review &amp; Confirm Detected Location</span>
            </p>
            {pendingCandidate.accuracy !== null && (
              <span className="text-[11px] font-mono text-slate-400">
                Accuracy: ±{Math.round(pendingCandidate.accuracy)} m
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Country</label>
              <input
                type="text"
                value={pendingCandidate.country}
                onChange={(e) =>
                  setPendingCandidate({ ...pendingCandidate, country: e.target.value })
                }
                className="w-full px-2.5 py-1.5 rounded bg-[#0D1424] border border-slate-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">State / Region</label>
              <input
                type="text"
                value={pendingCandidate.state}
                onChange={(e) =>
                  setPendingCandidate({ ...pendingCandidate, state: e.target.value })
                }
                placeholder="State or region"
                className="w-full px-2.5 py-1.5 rounded bg-[#0D1424] border border-slate-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">City</label>
              <input
                type="text"
                value={pendingCandidate.city}
                onChange={(e) =>
                  setPendingCandidate({ ...pendingCandidate, city: e.target.value })
                }
                placeholder="City"
                className="w-full px-2.5 py-1.5 rounded bg-[#0D1424] border border-slate-700 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono">
            <span>
              GPS: {pendingCandidate.latitude?.toFixed(5)}, {pendingCandidate.longitude?.toFixed(5)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {pendingCandidate.verified_at
                ? new Date(pendingCandidate.verified_at).toLocaleString()
                : ''}
            </span>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleConfirmGpsCandidate}
              className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-extrabold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Confirm Verified Location</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingCandidate(null);
                setManualMode(true);
              }}
              className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white"
            >
              Enter Manually Instead
            </button>
          </div>
        </div>
      )}

      {/* Primary Action Buttons */}
      {!pendingCandidate && (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={locating}
            onClick={handleRequestGps}
            className="px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-xs font-extrabold tracking-wide inline-flex items-center gap-2 transition-colors"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{locating ? 'Requesting Device Location...' : 'ALLOW LOCATION ACCESS'}</span>
          </button>

          {!manualMode && (
            <button
              type="button"
              onClick={() => {
                setManualMode(true);
                setErrorMsg(null);
              }}
              className="px-3.5 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Enter Manually</span>
            </button>
          )}
        </div>
      )}

      {/* Manual Fallback Inputs (Permission Denied or Manual Choice) */}
      {manualMode && !pendingCandidate && (
        <div className="p-3.5 rounded-lg bg-[#070B14] border border-slate-800 space-y-3">
          <p className="text-[11px] font-semibold text-amber-200">
            Manual Location Entry (Permission denied / GPS not stored — status: Manually provided location)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Country</label>
              <select
                value={manualCountry}
                onChange={(e) => setManualCountry(e.target.value)}
                className="w-full px-2.5 py-2 rounded bg-[#0D1424] border border-slate-700 text-xs text-white"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">State or Region</label>
              <input
                type="text"
                value={manualState}
                onChange={(e) => setManualState(e.target.value)}
                placeholder="e.g. Lagos, California"
                className="w-full px-2.5 py-2 rounded bg-[#0D1424] border border-slate-700 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">City</label>
              <input
                type="text"
                value={manualCity}
                onChange={(e) => setManualCity(e.target.value)}
                placeholder="e.g. Ikeja, Los Angeles"
                className="w-full px-2.5 py-2 rounded bg-[#0D1424] border border-slate-700 text-xs text-white"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleConfirmManual}
            className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#EAB308] text-[#070B14] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Save Manual Location</span>
          </button>
        </div>
      )}

      <p className="text-[11px] text-slate-400 leading-relaxed">
        Your location is shared only with your explicit consent and can be updated or revoked anytime from your account wallet. Address lookup uses Google Maps Platform (
        <a
          href="https://maps.google.com/help/terms_maps/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#38BDF8] hover:underline"
        >
          Google Maps Terms
        </a>
        {' & '}
        <a
          href="https://policies.google.com/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#38BDF8] hover:underline"
        >
          Privacy Policy
        </a>
        ).
      </p>
    </section>
  );
};
