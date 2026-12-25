import React, { useState, useEffect, useMemo } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { MapPin, ShieldCheck } from 'lucide-react';
import type { DeveloperLocationMapMarker } from '../types';
import { getGoogleMapsApiKey, dispatchGmpQuotaExceeded } from '../utils/mapsConfig';
import { formatReceiptDate } from '../utils/format';

interface ConsentingMarkerProps {
  marker: DeveloperLocationMapMarker;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
}

const ConsentingUserMarker: React.FC<ConsentingMarkerProps> = ({
  marker,
  isSelected,
  onSelect,
  onClose,
}) => {
  const [markerRef, markerInstance] = useAdvancedMarkerRef();

  const pinPalette =
    marker.account_type === 'employer'
      ? { background: '#2563EB', borderColor: '#93C5FD', glyphColor: '#FFFFFF' }
      : marker.account_type === 'creator'
      ? { background: '#059669', borderColor: '#6EE7B7', glyphColor: '#FFFFFF' }
      : { background: '#D4AF37', borderColor: '#FDE68A', glyphColor: '#070B14' };

  const roleLabel =
    marker.account_type === 'employer'
      ? 'Employer'
      : marker.account_type === 'creator'
      ? 'Creator'
      : marker.account_type === 'admin'
      ? 'Admin'
      : 'Earner';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: marker.latitude, lng: marker.longitude }}
        onClick={onSelect}
        title={`${marker.city || 'Verified User'}, ${marker.country} (${roleLabel})`}
      >
        <Pin
          background={pinPalette.background}
          borderColor={pinPalette.borderColor}
          glyphColor={pinPalette.glyphColor}
        />
      </AdvancedMarker>

      {isSelected && markerInstance && (
        <InfoWindow anchor={markerInstance} onCloseClick={onClose}>
          <div className="min-w-[210px] max-w-[260px] text-slate-900 p-1 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
              <span className="font-bold text-slate-950 truncate">{marker.full_name}</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold">
                {roleLabel}
              </span>
            </div>
            <p className="font-semibold text-slate-800">
              {[marker.city, marker.state, marker.country].filter(Boolean).join(', ') || 'Verified Region'}
            </p>
            <p className="text-[11px] font-semibold text-emerald-700">
              {marker.verification_status}
            </p>
            <p className="text-[11px] font-mono text-slate-600">
              {marker.latitude.toFixed(5)}, {marker.longitude.toFixed(5)}
              {marker.accuracy !== null ? ` (±${Math.round(marker.accuracy)}m)` : ''}
            </p>
            <p className="text-[10px] text-slate-500">
              Updated: {formatReceiptDate(marker.last_location_update)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface DeveloperLocationMapProps {
  markers: DeveloperLocationMapMarker[];
}

export const DeveloperLocationMap: React.FC<DeveloperLocationMapProps> = ({ markers }) => {
  const apiKey = getGoogleMapsApiKey();
  const [selectedMarker, setSelectedMarker] = useState<DeveloperLocationMapMarker | null>(null);

  const validMarkers = useMemo(
    () =>
      markers.filter(
        (m) =>
          m.verification_status === 'Verified GPS location' &&
          Number.isFinite(m.latitude) &&
          Number.isFinite(m.longitude)
      ),
    [markers]
  );

  useEffect(() => {
    if (
      selectedMarker &&
      !validMarkers.some((m) => m.user_id === selectedMarker.user_id)
    ) {
      setSelectedMarker(null);
    }
  }, [validMarkers, selectedMarker]);

  const initialCenter =
    validMarkers.length > 0
      ? {
          lat:
            validMarkers.reduce((sum, m) => sum + m.latitude, 0) /
            validMarkers.length,
          lng:
            validMarkers.reduce((sum, m) => sum + m.longitude, 0) /
            validMarkers.length,
        }
      : { lat: 9.082, lng: 8.6753 };

  const initialZoom = validMarkers.length === 1 ? 10 : validMarkers.length > 1 ? 3 : 3;

  return (
    <div className="bg-[#0D1424] border border-slate-800 rounded-xl overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#FDE68A] shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wide">
              LOCATION MAP
            </h3>
            <p className="text-xs text-slate-400">
              Displays only consenting users with active permission and Verified GPS location. Click a pin for details.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37] inline-block" />
            Earner
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB] inline-block" />
            Employer
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full bg-[#059669] inline-block" />
            Creator
          </span>
          <span className="px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-semibold inline-flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{validMarkers.length} Consenting GPS Pins</span>
          </span>
        </div>
      </div>

      {!apiKey ? (
        <div className="h-[360px] flex flex-col items-center justify-center text-center p-6 bg-[#070B14] space-y-2">
          <p className="text-sm font-semibold text-amber-200">
            Google Maps API Key Not Configured
          </p>
          <p className="text-xs text-slate-400 max-w-md">
            Configure <span className="font-mono text-white">VITE_GOOGLE_MAPS_API_KEY</span> to render the interactive developer Google Map. User location table records remain accessible above.
          </p>
        </div>
      ) : (
        <div className="relative w-full h-[460px] bg-[#070B14]">
          <APIProvider
            apiKey={apiKey}
            onError={() => dispatchGmpQuotaExceeded()}
          >
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={initialCenter}
              defaultZoom={initialZoom}
              gestureHandling="greedy"
              style={{ width: '100%', height: '100%' }}
            >
              {validMarkers.map((m) => (
                <ConsentingUserMarker
                  key={m.user_id}
                  marker={m}
                  isSelected={selectedMarker?.user_id === m.user_id}
                  onSelect={() => setSelectedMarker(m)}
                  onClose={() => setSelectedMarker(null)}
                />
              ))}
            </GoogleMap>
          </APIProvider>

          {validMarkers.length === 0 && (
            <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
              <div className="px-4 py-2 rounded-lg bg-[#070B14]/90 border border-slate-700 text-xs text-slate-200 shadow-lg">
                No consenting GPS-verified users match the active filter. Users with denied, revoked, or manual locations are excluded from the map.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
