// Firebase Auth Token Verifier & Admin Guard for Astro SSR, Cloudflare Pages, and Node Dev Runtime
// Uses Web Crypto API native to Cloudflare V8 runtime & Node.js 20+

export const DEFAULT_ADMIN_EMAIL = 'bunnysusanfabio@gmail.com';
export const PRIMARY_ADMIN_EMAIL = DEFAULT_ADMIN_EMAIL;

export function getAllowedAdminEmails(env?: any): string[] {
  const procEnv = typeof process !== 'undefined' ? process.env : {};
  const raw =
    env?.ADMIN_EMAILS ||
    procEnv.ADMIN_EMAILS ||
    import.meta.env?.ADMIN_EMAILS ||
    DEFAULT_ADMIN_EMAIL;

  const list = String(raw)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return list.length > 0 ? list : [DEFAULT_ADMIN_EMAIL];
}

export function isAdminEmail(email?: string | null, env?: any): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return getAllowedAdminEmails(env).includes(normalized);
}

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name?: string;
  tokenPayload?: any;
}

let cachedJwks: { keys: any[]; fetchedAt: number } | null = null;

async function getGoogleJwks(): Promise<any[]> {
  const now = Date.now();
  if (cachedJwks && now - cachedJwks.fetchedAt < 3600000) {
    return cachedJwks.keys;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
  try {
    const res = await fetch(
      'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
      controller ? { signal: controller.signal } : undefined
    );
    if (res.ok) {
      const data: any = await res.json();
      if (Array.isArray(data.keys) && data.keys.length > 0) {
        cachedJwks = { keys: data.keys, fetchedAt: now };
        return cachedJwks.keys;
      }
    }
  } catch (err) {
    console.warn('Failed to fetch Google JWKS:', err);
  } finally {
    if (timer) clearTimeout(timer);
  }

  return cachedJwks?.keys || [];
}

function decodeBase64UrlToString(segment: string): string {
  const b64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  return atob(padded);
}

export async function verifyFirebaseToken(
  authHeader: string | null,
  projectId: string = 'cdsure-c360f',
  options?: { allowDevSynthetic?: boolean }
): Promise<{ success: boolean; user?: AuthenticatedUser; error?: string }> {
  if (!authHeader) {
    return { success: false, error: 'Missing Authorization header. Please sign in.' };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) {
    return { success: false, error: 'Malformed token in Authorization header.' };
  }

  // Only permit synthetic dev tokens when explicitly enabled by local Vite dev middleware
  if (options?.allowDevSynthetic && token.startsWith('dev_')) {
    const raw = token.slice(4);
    const [uidPart, emailPart] = raw.split('|');
    return {
      success: true,
      user: {
        uid: uidPart || 'dev_user',
        email: (emailPart || 'dev@intercoolerservice.com').trim().toLowerCase(),
      },
    };
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    return { success: false, error: 'Invalid JWT structure. Expected 3 segments.' };
  }

  try {
    const headerJson = decodeBase64UrlToString(parts[0]);
    const payloadJson = decodeBase64UrlToString(parts[1]);
    const header = JSON.parse(headerJson);
    const payload = JSON.parse(payloadJson);

    const now = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < now) {
      return { success: false, error: 'Authentication session expired. Please sign in again.' };
    }

    const expectedProj = (projectId || 'cdsure-c360f').trim();
    if (payload.aud !== expectedProj) {
      return { success: false, error: 'Invalid authentication token audience.' };
    }
    const expectedIss = `https://securetoken.google.com/${expectedProj}`;
    if (payload.iss && payload.iss !== expectedIss) {
      return { success: false, error: 'Invalid authentication token issuer.' };
    }

    if (!header.kid || !crypto?.subtle) {
      return { success: false, error: 'Authentication token signature cannot be verified.' };
    }

    const jwks = await getGoogleJwks();
    const jwk = jwks.find((k: any) => k.kid === header.kid);
    if (!jwk) {
      return { success: false, error: 'Unrecognized token signing key. Please sign in again.' };
    }

    const key = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const encoder = new TextEncoder();
    const data = encoder.encode(`${parts[0]}.${parts[1]}`);
    const signature = Uint8Array.from(decodeBase64UrlToString(parts[2]), (c) => c.charCodeAt(0));

    const isValid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data);
    if (!isValid) {
      return { success: false, error: 'Invalid token cryptographic signature.' };
    }

    if (!payload.sub) {
      return { success: false, error: 'Token missing user identity subject.' };
    }

    return {
      success: true,
      user: {
        uid: payload.sub,
        email: String(payload.email || '').trim().toLowerCase(),
        name: payload.name || '',
        tokenPayload: payload,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Token verification failed.' };
  }
}

export async function requireAdmin(
  authHeader: string | null,
  projectIdOrEnv: string | Record<string, any> = 'cdsure-c360f',
  options?: { allowDevSynthetic?: boolean; env?: any }
): Promise<{ success: boolean; status: number; user?: AuthenticatedUser; error?: string }> {
  const resolvedEnv =
    typeof projectIdOrEnv === 'object' && projectIdOrEnv !== null ? projectIdOrEnv : options?.env;
  const projectId =
    typeof projectIdOrEnv === 'string' && projectIdOrEnv.trim()
      ? projectIdOrEnv.trim()
      : String(resolvedEnv?.FIREBASE_PROJECT_ID || 'cdsure-c360f').trim();

  const auth = await verifyFirebaseToken(authHeader, projectId, options);
  if (!auth.success || !auth.user) {
    return { success: false, status: 401, error: auth.error || 'Authentication required.' };
  }
  if (!isAdminEmail(auth.user.email, resolvedEnv)) {
    return {
      success: false,
      status: 403,
      error: `Access denied. Admin portal is restricted to authorized administrators.`,
    };
  }
  return { success: true, status: 200, user: auth.user };
}
