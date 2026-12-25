import { verifyFirebaseToken, requireAdmin } from './auth';
import {
  resolveServerEnv,
  ensureDatabaseSchema,
  ensureUserRecord,
  recordSecurityLog,
} from '../lib/database';
import { checkRateLimit, getClientIp } from './rateLimit';
import { writeAuditLog } from './commissionService';
import { findCountryOption } from '../utils/countries';
import { fetchWithTimeout } from '../utils/http';
import type {
  LocationPermissionStatus,
  LocationVerificationMethod,
  LocationVerificationStatus,
  UserLocationPayload,
} from '../types';

export const LOCATION_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

export const LOCATION_RETENTION_DAYS = 30;
export const LOCATION_RETENTION_POLICY_TEXT =
  'Voluntary GPS verification coordinates are retained for up to 30 days for account security and country verification unless you revoke permission earlier, which immediately clears your stored coordinates.';

function jsonRes(payload: any, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...LOCATION_CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function addDaysIso(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function isValidLatLng(lat: any, lng: any): boolean {
  const nLat = Number(lat);
  const nLng = Number(lng);
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat >= -90 &&
    nLat <= 90 &&
    nLng >= -180 &&
    nLng <= 180 &&
    !(nLat === 0 && nLng === 0)
  );
}

function cleanText(val: any, maxLen: number = 120): string {
  return String(val ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export interface NormalizedLocationState {
  country: string;
  country_code: string;
  state: string;
  city: string;
  formatted_address: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  permission_status: LocationPermissionStatus;
  verification_status: LocationVerificationStatus;
  verification_method: LocationVerificationMethod;
  consent_granted: boolean;
  place_id: string | null;
  verified_at: string | null;
  revoked_at: string | null;
  retention_expires_at: string | null;
}

export function normalizeIncomingLocation(
  raw: Partial<UserLocationPayload> | null | undefined,
  existingRow?: any
): NormalizedLocationState {
  const nowIso = new Date().toISOString();
  const methodRaw = String(raw?.verification_method || '').trim().toLowerCase();
  const permRaw = String(raw?.permission_status || '').trim();

  if (methodRaw === 'revoked' || permRaw === 'revoked') {
    return {
      country: cleanText(raw?.country ?? existingRow?.country ?? '', 100),
      country_code: cleanText(raw?.country_code ?? existingRow?.country_code ?? '', 8).toUpperCase(),
      state: cleanText(raw?.state ?? existingRow?.state ?? '', 100),
      city: cleanText(raw?.city ?? existingRow?.city ?? '', 100),
      formatted_address: null,
      latitude: null,
      longitude: null,
      accuracy: null,
      permission_status: 'revoked',
      verification_status: 'Permission denied',
      verification_method: 'revoked',
      consent_granted: false,
      place_id: null,
      verified_at: null,
      revoked_at: nowIso,
      retention_expires_at: null,
    };
  }

  const wantsGps =
    methodRaw === 'browser_gps' &&
    permRaw === 'granted' &&
    raw?.consent_granted !== false &&
    isValidLatLng(raw?.latitude, raw?.longitude);

  if (wantsGps) {
    const rawCountry = cleanText(raw?.country, 100);
    const matched = rawCountry ? findCountryOption(rawCountry) : null;
    const countryCode = cleanText(
      raw?.country_code || (matched && matched.name.toLowerCase() === rawCountry.toLowerCase() ? matched.code : ''),
      8
    ).toUpperCase();
    const nAcc = raw?.accuracy !== null && raw?.accuracy !== undefined ? Number(raw.accuracy) : null;

    return {
      country: rawCountry,
      country_code: countryCode,
      state: cleanText(raw?.state, 100),
      city: cleanText(raw?.city, 100),
      formatted_address: cleanText(raw?.formatted_address, 220) || null,
      latitude: Math.round(Number(raw!.latitude) * 1e6) / 1e6,
      longitude: Math.round(Number(raw!.longitude) * 1e6) / 1e6,
      accuracy: nAcc !== null && Number.isFinite(nAcc) && nAcc >= 0 ? Math.round(nAcc * 100) / 100 : null,
      permission_status: 'granted',
      verification_status: 'Verified GPS location',
      verification_method: 'browser_gps',
      consent_granted: true,
      place_id: cleanText(raw?.place_id, 140) || null,
      verified_at: cleanText(raw?.verified_at, 64) || nowIso,
      revoked_at: null,
      retention_expires_at: addDaysIso(LOCATION_RETENTION_DAYS),
    };
  }

  const hasManualLocation =
    Boolean(cleanText(raw?.country, 100)) ||
    Boolean(cleanText(raw?.state, 100)) ||
    Boolean(cleanText(raw?.city, 100));

  if (methodRaw === 'manual_entry' || hasManualLocation) {
    const rawCountry = cleanText(raw?.country, 100);
    const matched = rawCountry ? findCountryOption(rawCountry) : null;
    const countryCode = cleanText(
      raw?.country_code || (matched && matched.name.toLowerCase() === rawCountry.toLowerCase() ? matched.code : ''),
      8
    ).toUpperCase();

    return {
      country: rawCountry,
      country_code: countryCode,
      state: cleanText(raw?.state, 100),
      city: cleanText(raw?.city, 100),
      formatted_address: null,
      latitude: null,
      longitude: null,
      accuracy: null,
      permission_status: permRaw === 'Permission denied' ? 'Permission denied' : 'Permission denied',
      verification_status: 'Manually provided location',
      verification_method: 'manual_entry',
      consent_granted: false,
      place_id: null,
      verified_at: nowIso,
      revoked_at: null,
      retention_expires_at: null,
    };
  }

  if (permRaw === 'Permission denied') {
    return {
      country: cleanText(existingRow?.country ?? '', 100),
      country_code: cleanText(existingRow?.country_code ?? '', 8).toUpperCase(),
      state: cleanText(existingRow?.state ?? '', 100),
      city: cleanText(existingRow?.city ?? '', 100),
      formatted_address: null,
      latitude: null,
      longitude: null,
      accuracy: null,
      permission_status: 'Permission denied',
      verification_status: 'Permission denied',
      verification_method: 'manual_entry',
      consent_granted: false,
      place_id: null,
      verified_at: null,
      revoked_at: nowIso,
      retention_expires_at: null,
    };
  }

  return {
    country: '',
    country_code: '',
    state: '',
    city: '',
    formatted_address: null,
    latitude: null,
    longitude: null,
    accuracy: null,
    permission_status: 'pending',
    verification_status: 'Verification pending',
    verification_method: 'pending',
    consent_granted: false,
    place_id: null,
    verified_at: null,
    revoked_at: null,
    retention_expires_at: null,
  };
}

export async function persistUserLocation(
  db: any,
  userId: string,
  payload: Partial<UserLocationPayload> | null | undefined,
  options?: {
    actorUserId?: string;
    actorEmail?: string;
    action?: string;
    ipAddress?: string | null;
    provider?: string;
  }
): Promise<NormalizedLocationState | null> {
  if (!db || !userId) return null;
  await ensureDatabaseSchema(db);

  const existing = await db
    .prepare('SELECT * FROM user_locations WHERE user_id = ?')
    .bind(userId)
    .first()
    .catch(() => null);

  const norm = normalizeIncomingLocation(payload, existing);
  const nowIso = new Date().toISOString();
  const consentInt = norm.consent_granted ? 1 : 0;

  await db
    .prepare(
      `INSERT INTO user_locations (
         id, user_id, country, country_code, state, city, formatted_address,
         latitude, longitude, accuracy, permission_status, verification_status, verification_method,
         consent_granted, consent_version, place_id, retention_expires_at, revoked_at, last_verified_at,
         created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-v1', ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         country = excluded.country,
         country_code = excluded.country_code,
         state = excluded.state,
         city = excluded.city,
         formatted_address = excluded.formatted_address,
         latitude = excluded.latitude,
         longitude = excluded.longitude,
         accuracy = excluded.accuracy,
         permission_status = excluded.permission_status,
         verification_status = excluded.verification_status,
         verification_method = excluded.verification_method,
         consent_granted = excluded.consent_granted,
         place_id = excluded.place_id,
         retention_expires_at = excluded.retention_expires_at,
         revoked_at = excluded.revoked_at,
         last_verified_at = COALESCE(excluded.last_verified_at, user_locations.last_verified_at),
         updated_at = excluded.updated_at`
    )
    .bind(
      makeId('loc'),
      userId,
      norm.country,
      norm.country_code,
      norm.state,
      norm.city,
      norm.formatted_address,
      norm.latitude,
      norm.longitude,
      norm.accuracy,
      norm.permission_status,
      norm.verification_status,
      norm.verification_method,
      consentInt,
      norm.place_id,
      norm.retention_expires_at,
      norm.revoked_at,
      norm.verified_at,
      nowIso,
      nowIso
    )
    .run();

  const consentText =
    'Allow location access to help us verify your country and improve account security.';

  await db
    .prepare(
      `INSERT INTO location_permissions (
         id, user_id, country, state, city, latitude, longitude, accuracy,
         permission_status, verification_status, verification_method, consent_granted,
         consent_text, granted_at, revoked_at, created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         country = excluded.country,
         state = excluded.state,
         city = excluded.city,
         latitude = excluded.latitude,
         longitude = excluded.longitude,
         accuracy = excluded.accuracy,
         permission_status = excluded.permission_status,
         verification_status = excluded.verification_status,
         verification_method = excluded.verification_method,
         consent_granted = excluded.consent_granted,
         granted_at = COALESCE(excluded.granted_at, location_permissions.granted_at),
         revoked_at = excluded.revoked_at,
         updated_at = excluded.updated_at`
    )
    .bind(
      makeId('lperm'),
      userId,
      norm.country,
      norm.state,
      norm.city,
      norm.latitude,
      norm.longitude,
      norm.accuracy,
      norm.permission_status,
      norm.verification_status,
      norm.verification_method,
      consentInt,
      consentText,
      norm.consent_granted ? nowIso : null,
      norm.revoked_at,
      nowIso,
      nowIso
    )
    .run();

  if (norm.verification_method !== 'pending') {
    await db
      .prepare(
        `INSERT INTO location_verifications (
           id, user_id, country, country_code, state, city, formatted_address,
           latitude, longitude, accuracy, permission_status, verification_status, verification_method,
           provider, place_id, verified_at, created_at, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        makeId('lver'),
        userId,
        norm.country,
        norm.country_code,
        norm.state,
        norm.city,
        norm.formatted_address,
        norm.latitude,
        norm.longitude,
        norm.accuracy,
        norm.permission_status,
        norm.verification_status,
        norm.verification_method,
        options?.provider ||
          (norm.verification_method === 'browser_gps'
            ? 'google_geocoding'
            : norm.verification_method),
        norm.place_id,
        norm.verified_at || nowIso,
        nowIso,
        nowIso
      )
      .run();
  }

  const historyAction =
    options?.action ||
    (norm.verification_method === 'revoked'
      ? 'location_permission_revoked'
      : norm.verification_method === 'browser_gps'
      ? 'gps_location_verified'
      : norm.verification_method === 'manual_entry'
      ? 'manual_location_saved'
      : 'location_initialized');

  await db
    .prepare(
      `INSERT INTO location_update_history (
         id, user_id, country, state, city, latitude, longitude, accuracy,
         permission_status, verification_status, verification_method, action, actor_user_id,
         created_at, updated_at
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      makeId('lhist'),
      userId,
      norm.country,
      norm.state,
      norm.city,
      norm.latitude,
      norm.longitude,
      norm.accuracy,
      norm.permission_status,
      norm.verification_status,
      norm.verification_method,
      historyAction,
      options?.actorUserId || userId,
      nowIso,
      nowIso
    )
    .run();

  await writeAuditLog(db, {
    actorUserId: options?.actorUserId || userId,
    actorEmail: options?.actorEmail || null,
    action: historyAction,
    entityType: 'user_location',
    entityId: userId,
    ipAddress: options?.ipAddress || null,
    details: `${norm.verification_status} (${norm.city || '—'}, ${norm.state || '—'}, ${norm.country || '—'}) · permission=${norm.permission_status}`,
  });

  if (norm.verification_method === 'revoked' || norm.verification_method === 'browser_gps') {
    await recordSecurityLog(db, {
      userId,
      userEmail: options?.actorEmail || null,
      eventType: historyAction,
      severity: 'info',
      ipAddress: options?.ipAddress || null,
      details: `${norm.verification_status} (${norm.country || 'Unknown Country'})`,
    });
  }

  return norm;
}

function parseAddressComponents(
  components: Array<any>,
  mode: 'v4' | 'v3'
): { country: string; country_code: string; state: string; city: string } {
  let country = '';
  let countryCode = '';
  let state = '';
  let city = '';

  const getLong = (c: any) =>
    mode === 'v4' ? cleanText(c?.longText || c?.shortText, 100) : cleanText(c?.long_name || c?.short_name, 100);
  const getShort = (c: any) =>
    mode === 'v4' ? cleanText(c?.shortText || c?.longText, 16) : cleanText(c?.short_name || c?.long_name, 16);

  for (const c of components || []) {
    const types: string[] = Array.isArray(c?.types) ? c.types : [];
    if (types.includes('country') && !country) {
      country = getLong(c);
      countryCode = getShort(c).toUpperCase();
    } else if (types.includes('administrative_area_level_1') && !state) {
      state = getLong(c);
    } else if (types.includes('locality') && !city) {
      city = getLong(c);
    } else if (types.includes('postal_town') && !city) {
      city = getLong(c);
    } else if (types.includes('administrative_area_level_2') && !city) {
      city = getLong(c);
    } else if ((types.includes('sublocality_level_1') || types.includes('sublocality')) && !city) {
      city = getLong(c);
    }
  }

  if (!state && city) state = city;
  if (!city && state) city = state;

  return { country, country_code: countryCode, state, city };
}

async function authenticateRequest(request: Request, env: any) {
  const resolved = resolveServerEnv(env);
  const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
  return verifyFirebaseToken(authHeader, resolved.FIREBASE_PROJECT_ID, {
    allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
  });
}

export async function handleReverseGeocode(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const ip = getClientIp(request);
    const limit = checkRateLimit(`geocode:${ip}`, 30, 60_000);
    if (!limit.allowed) {
      return jsonRes(
        {
          success: false,
          error: 'Too many location verification requests. Please wait a minute or enter manually.',
        },
        429
      );
    }

    const body: any = await request.json().catch(() => ({}));
    const lat = Number(body.latitude);
    const lng = Number(body.longitude);
    const accuracy =
      body.accuracy !== null && body.accuracy !== undefined && Number.isFinite(Number(body.accuracy))
        ? Math.round(Number(body.accuracy) * 100) / 100
        : null;

    if (!isValidLatLng(lat, lng)) {
      return jsonRes(
        { success: false, error: 'Valid browser GPS latitude and longitude are required.' },
        400
      );
    }

    const apiKey = resolved.GOOGLE_MAPS_API_KEY || resolved.VITE_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      return jsonRes(
        {
          success: false,
          error:
            'Google Maps Geocoding API key is not configured on the server. Enter your Country, State, and City manually.',
          code: 'MAPS_KEY_MISSING',
        },
        503
      );
    }

    const v4Url = `https://geocode.googleapis.com/v4/geocode/location?location.latitude=${encodeURIComponent(
      lat
    )}&location.longitude=${encodeURIComponent(lng)}&languageCode=en`;

    const v4Res = await fetchWithTimeout(
      v4Url,
      {
        method: 'GET',
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents,results.types',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      },
      6000
    );

    const v4Data: any = await v4Res.json().catch(() => null);

    if (
      v4Res.status === 429 ||
      v4Data?.error?.status === 'RESOURCE_EXHAUSTED' ||
      String(v4Data?.error?.message || '').toLowerCase().includes('quota')
    ) {
      return jsonRes(
        {
          success: false,
          code: 'RESOURCE_EXHAUSTED',
          error:
            'Google Maps geocoding quota exceeded. Please enter your Country, State, and City manually.',
        },
        429
      );
    }

    if (v4Res.ok && Array.isArray(v4Data?.results) && v4Data.results.length > 0) {
      const top = v4Data.results[0];
      const parsed = parseAddressComponents(top.addressComponents || [], 'v4');
      if (parsed.country || parsed.city || parsed.state) {
        return jsonRes({
          success: true,
          provider: 'google_geocoding_v4',
          location: {
            country: parsed.country,
            country_code: parsed.country_code,
            state: parsed.state,
            city: parsed.city,
            formatted_address: cleanText(top.formattedAddress, 220),
            place_id: cleanText(top.placeId, 140) || null,
            latitude: Math.round(lat * 1e6) / 1e6,
            longitude: Math.round(lng * 1e6) / 1e6,
            accuracy,
            verified_at: new Date().toISOString(),
          },
        });
      }
    }

    // Fallback to Geocoding API v3 only if v4 wasn't enabled on the key or returned empty
    if (v4Res.status === 403 || v4Res.status === 404 || (v4Res.ok && (!v4Data?.results || v4Data.results.length === 0))) {
      const v3Url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${encodeURIComponent(
        `${lat},${lng}`
      )}&language=en&key=${encodeURIComponent(apiKey)}`;
      const v3Res = await fetchWithTimeout(
        v3Url,
        {
          headers: { 'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio' },
        },
        6000
      );
      const v3Data: any = await v3Res.json().catch(() => null);

      if (v3Res.status === 429 || v3Data?.status === 'OVER_QUERY_LIMIT' || v3Data?.status === 'OVER_DAILY_LIMIT') {
        return jsonRes(
          {
            success: false,
            code: 'RESOURCE_EXHAUSTED',
            error:
              'Google Maps geocoding quota exceeded. Please enter your Country, State, and City manually.',
          },
          429
        );
      }

      if (v3Data?.status === 'OK' && Array.isArray(v3Data.results) && v3Data.results.length > 0) {
        const top = v3Data.results[0];
        const parsed = parseAddressComponents(top.address_components || [], 'v3');
        if (parsed.country || parsed.city || parsed.state) {
          return jsonRes({
            success: true,
            provider: 'google_geocoding_v3',
            location: {
              country: parsed.country,
              country_code: parsed.country_code,
              state: parsed.state,
              city: parsed.city,
              formatted_address: cleanText(top.formatted_address, 220),
              place_id: cleanText(top.place_id, 140) || null,
              latitude: Math.round(lat * 1e6) / 1e6,
              longitude: Math.round(lng * 1e6) / 1e6,
              accuracy,
              verified_at: new Date().toISOString(),
            },
          });
        }
      }

      if (v3Data?.status === 'ZERO_RESULTS' || (v4Res.ok && Array.isArray(v4Data?.results) && v4Data.results.length === 0)) {
        return jsonRes(
          {
            success: false,
            code: 'ZERO_RESULTS',
            error:
              'Coordinates received, but Google Geocoding could not match a city/country name here. Please enter your Country, State, and City manually.',
          },
          404
        );
      }
    }

    return jsonRes(
      {
        success: false,
        code: 'GEOCODE_FAILED',
        error:
          v4Data?.error?.message ||
          'Unable to resolve address from coordinates right now. You may enter your Country, State, and City manually.',
      },
      502
    );
  } catch (err: any) {
    return jsonRes(
      {
        success: false,
        error: err?.message || 'Reverse geocoding request failed.',
      },
      500
    );
  }
}

export async function handleGetMyLocation(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const [locRow, permRow, histRes] = await Promise.all([
      db.prepare('SELECT * FROM user_locations WHERE user_id = ?').bind(auth.user.uid).first().catch(() => null),
      db.prepare('SELECT * FROM location_permissions WHERE user_id = ?').bind(auth.user.uid).first().catch(() => null),
      db
        .prepare(
          `SELECT id, user_id, country, state, city, latitude, longitude, accuracy,
                  permission_status, verification_status, verification_method, action, created_at, updated_at
           FROM location_update_history
           WHERE user_id = ?
           ORDER BY created_at DESC
           LIMIT 15`
        )
        .bind(auth.user.uid)
        .all()
        .catch(() => ({ results: [] })),
    ]);

    return jsonRes({
      success: true,
      location: locRow
        ? {
            ...locRow,
            consent_granted: Number(locRow.consent_granted) === 1,
          }
        : {
            user_id: auth.user.uid,
            country: '',
            country_code: '',
            state: '',
            city: '',
            formatted_address: null,
            latitude: null,
            longitude: null,
            accuracy: null,
            permission_status: 'pending',
            verification_status: 'Verification pending',
            verification_method: 'pending',
            consent_granted: false,
            retention_expires_at: null,
            revoked_at: null,
            last_verified_at: null,
          },
      permission: permRow || null,
      history: histRes?.results || [],
      retentionPolicy: {
        days: LOCATION_RETENTION_DAYS,
        notice: LOCATION_RETENTION_POLICY_TEXT,
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load location details.' }, 500);
  }
}

export async function handleVerifyOrUpdateLocation(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    const body: any = await request.json().catch(() => ({}));
    const methodRaw = String(body.verification_method || '').trim().toLowerCase();

    if (methodRaw === 'browser_gps') {
      if (body.consent_granted !== true) {
        return jsonRes(
          { success: false, error: 'Explicit user consent is required to verify GPS location.' },
          400
        );
      }
      if (!isValidLatLng(body.latitude, body.longitude)) {
        return jsonRes(
          { success: false, error: 'Valid GPS coordinates from browser geolocation are required.' },
          400
        );
      }
    } else {
      const country = cleanText(body.country, 100);
      const state = cleanText(body.state, 100);
      const city = cleanText(body.city, 100);
      if (!country || !state || !city) {
        return jsonRes(
          { success: false, error: 'Please provide Country, State or Region, and City.' },
          400
        );
      }
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const saved = await persistUserLocation(
      db,
      auth.user.uid,
      {
        country: body.country,
        country_code: body.country_code,
        state: body.state,
        city: body.city,
        formatted_address: body.formatted_address,
        latitude: methodRaw === 'browser_gps' ? Number(body.latitude) : null,
        longitude: methodRaw === 'browser_gps' ? Number(body.longitude) : null,
        accuracy:
          methodRaw === 'browser_gps' && Number.isFinite(Number(body.accuracy))
            ? Number(body.accuracy)
            : null,
        permission_status: methodRaw === 'browser_gps' ? 'granted' : 'Permission denied',
        verification_status:
          methodRaw === 'browser_gps' ? 'Verified GPS location' : 'Manually provided location',
        verification_method: methodRaw === 'browser_gps' ? 'browser_gps' : 'manual_entry',
        place_id: body.place_id || null,
        verified_at: body.verified_at || new Date().toISOString(),
        consent_granted: methodRaw === 'browser_gps',
      },
      {
        actorUserId: auth.user.uid,
        actorEmail: auth.user.email,
        action:
          methodRaw === 'browser_gps'
            ? 'user_updated_gps_location'
            : 'user_updated_manual_location',
        ipAddress: getClientIp(request),
      }
    );

    return jsonRes({
      success: true,
      location: saved,
      retentionPolicy: {
        days: LOCATION_RETENTION_DAYS,
        notice: LOCATION_RETENTION_POLICY_TEXT,
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to save location.' }, 500);
  }
}

export async function handleRevokeLocation(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const auth = await authenticateRequest(request, env);
    if (!auth.success || !auth.user) {
      return jsonRes({ success: false, error: auth.error || 'Authentication required.' }, 401);
    }

    await ensureDatabaseSchema(db);
    await ensureUserRecord(db, auth.user.uid, auth.user.email, auth.user.name || '');

    const body: any = await request.json().catch(() => ({}));
    const saved = await persistUserLocation(
      db,
      auth.user.uid,
      {
        country: body.keepRegion ? body.country : '',
        country_code: body.keepRegion ? body.country_code : '',
        state: body.keepRegion ? body.state : '',
        city: body.keepRegion ? body.city : '',
        latitude: null,
        longitude: null,
        accuracy: null,
        permission_status: 'revoked',
        verification_status: 'Permission denied',
        verification_method: 'revoked',
        consent_granted: false,
      },
      {
        actorUserId: auth.user.uid,
        actorEmail: auth.user.email,
        action: 'location_permission_revoked',
        ipAddress: getClientIp(request),
      }
    );

    return jsonRes({
      success: true,
      location: saved,
      message: 'Location permission revoked and stored GPS coordinates removed.',
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to revoke location permission.' }, 500);
  }
}

export async function handleAdminLocations(request: Request, env: any): Promise<Response> {
  try {
    const resolved = resolveServerEnv(env);
    const db = resolved.DB;
    if (!db) return jsonRes({ success: false, error: 'Database unavailable.' }, 503);

    const authHeader = request.headers.get('Authorization') || request.headers.get('authorization');
    const adminCheck = await requireAdmin(authHeader, resolved, {
      allowDevSynthetic: Boolean(env?.ALLOW_DEV_SYNTHETIC),
      env: resolved,
    });
    if (!adminCheck.success || !adminCheck.user) {
      return jsonRes(
        { success: false, error: adminCheck.error || 'Developer / Admin access required.' },
        adminCheck.status
      );
    }

    await ensureDatabaseSchema(db);

    const url = new URL(request.url);
    const searchQ = (url.searchParams.get('search') || '').trim().toLowerCase();
    const countryQ = (url.searchParams.get('country') || '').trim().toLowerCase();
    const stateQ = (url.searchParams.get('state') || '').trim().toLowerCase();
    const cityQ = (url.searchParams.get('city') || '').trim().toLowerCase();
    const accountTypeQ = (url.searchParams.get('accountType') || '').trim().toLowerCase();
    const statusQ = (url.searchParams.get('verificationStatus') || '').trim().toLowerCase();

    const rowsRes = await db
      .prepare(
        `SELECT
           u.id AS user_id,
           COALESCE(u.full_name, u.name, 'Account Holder') AS full_name,
           u.role AS account_type,
           u.email,
           u.country AS user_country_code,
           u.created_at AS registration_date,
           u.is_activated,
           ul.country AS loc_country,
           ul.country_code AS loc_country_code,
           ul.state AS loc_state,
           ul.city AS loc_city,
           ul.latitude,
           ul.longitude,
           ul.accuracy,
           ul.permission_status,
           ul.verification_status,
           ul.verification_method,
           ul.consent_granted,
           ul.revoked_at,
           ul.retention_expires_at,
           COALESCE(ul.updated_at, ul.last_verified_at) AS last_location_update
         FROM users u
         LEFT JOIN user_locations ul ON ul.user_id = u.id
         ORDER BY COALESCE(ul.updated_at, u.created_at) DESC
         LIMIT 500`
      )
      .all()
      .catch(() => ({ results: [] }));

    const rawRows: any[] = rowsRes?.results || [];

    const allFormatted = rawRows.map((r) => {
      const countryOption = findCountryOption(r.loc_country || r.loc_country_code || r.user_country_code || '');
      const countryName = r.loc_country || (r.user_country_code ? countryOption.name : '');
      const countryCode = (r.loc_country_code || r.user_country_code || '').toUpperCase();
      const verificationStatus: LocationVerificationStatus =
        r.verification_status === 'Verified GPS location' ||
        r.verification_status === 'Manually provided location' ||
        r.verification_status === 'Permission denied' ||
        r.verification_status === 'Verification pending'
          ? r.verification_status
          : 'Verification pending';
      const permissionStatus = r.permission_status || 'pending';
      const consentGranted = Number(r.consent_granted ?? 0) === 1 && !r.revoked_at && permissionStatus === 'granted';
      const hasValidCoords = consentGranted && isValidLatLng(r.latitude, r.longitude);

      return {
        user_id: r.user_id,
        full_name: r.full_name || 'Account Holder',
        account_type: r.account_type || 'earner',
        email: r.email || '',
        country: countryName || '',
        country_code: countryCode,
        state: r.loc_state || '',
        city: r.loc_city || '',
        verification_status: verificationStatus,
        permission_status: permissionStatus,
        verification_method: r.verification_method || 'pending',
        latitude: hasValidCoords ? Number(r.latitude) : null,
        longitude: hasValidCoords ? Number(r.longitude) : null,
        accuracy:
          hasValidCoords && r.accuracy !== null && r.accuracy !== undefined && Number.isFinite(Number(r.accuracy))
            ? Number(r.accuracy)
            : null,
        last_location_update: r.last_location_update || null,
        registration_date: r.registration_date,
        is_activated: Number(r.is_activated ?? 0) === 1,
        consent_granted: consentGranted,
        retention_expires_at: r.retention_expires_at || null,
      };
    });

    const filteredRows = allFormatted.filter((row) => {
      if (countryQ && row.country.toLowerCase() !== countryQ && row.country_code.toLowerCase() !== countryQ) {
        return false;
      }
      if (stateQ && row.state.toLowerCase() !== stateQ) return false;
      if (cityQ && row.city.toLowerCase() !== cityQ) return false;
      if (accountTypeQ && row.account_type.toLowerCase() !== accountTypeQ) return false;
      if (statusQ && row.verification_status.toLowerCase() !== statusQ) return false;
      if (searchQ) {
        const hay = `${row.user_id} ${row.full_name} ${row.email} ${row.country} ${row.state} ${row.city} ${row.account_type} ${row.verification_status}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    // Map markers ONLY include consenting users with active permission and Verified GPS location
    const mapMarkers = filteredRows
      .filter(
        (row) =>
          row.verification_status === 'Verified GPS location' &&
          row.permission_status === 'granted' &&
          row.consent_granted &&
          row.latitude !== null &&
          row.longitude !== null
      )
      .map((row) => ({
        user_id: row.user_id,
        full_name: row.full_name,
        account_type: row.account_type,
        country: row.country,
        state: row.state,
        city: row.city,
        verification_status: row.verification_status,
        latitude: row.latitude as number,
        longitude: row.longitude as number,
        accuracy: row.accuracy,
        last_location_update: row.last_location_update || row.registration_date,
      }));

    const distinctSet = (arr: string[]) =>
      Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));

    const stats = {
      totalUsers: allFormatted.length,
      verifiedGpsCount: allFormatted.filter((r) => r.verification_status === 'Verified GPS location').length,
      manualCount: allFormatted.filter((r) => r.verification_status === 'Manually provided location').length,
      deniedCount: allFormatted.filter((r) => r.verification_status === 'Permission denied').length,
      pendingCount: allFormatted.filter((r) => r.verification_status === 'Verification pending').length,
      consentingMapCount: mapMarkers.length,
    };

    await writeAuditLog(db, {
      actorUserId: adminCheck.user.uid,
      actorEmail: adminCheck.user.email,
      action: 'admin_locations_viewed',
      entityType: 'location_dashboard',
      entityId: adminCheck.user.uid,
      ipAddress: getClientIp(request),
      details: `Viewed ${filteredRows.length} user location records (${mapMarkers.length} consenting GPS map markers)`,
    });

    return jsonRes({
      success: true,
      rows: filteredRows,
      mapMarkers,
      stats,
      filterOptions: {
        countries: distinctSet(allFormatted.map((r) => r.country)),
        states: distinctSet(allFormatted.map((r) => r.state)),
        cities: distinctSet(allFormatted.map((r) => r.city)),
        accountTypes: distinctSet(allFormatted.map((r) => r.account_type)),
        verificationStatuses: [
          'Verified GPS location',
          'Manually provided location',
          'Verification pending',
          'Permission denied',
        ],
      },
      retentionPolicy: {
        days: LOCATION_RETENTION_DAYS,
        notice: LOCATION_RETENTION_POLICY_TEXT,
      },
    });
  } catch (err: any) {
    return jsonRes({ success: false, error: err?.message || 'Failed to load admin location data.' }, 500);
  }
}
