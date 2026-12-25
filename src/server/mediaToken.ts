// Cryptographic HMAC-SHA256 Token Engine for Protected Media Access (Task Evidence, Sensitive Docs, & Adult Video Streaming)
// Uses Web Crypto API native to Cloudflare Workers & Node.js 20+.

import { getMediaSigningSecret } from '../lib/database';

export type ProtectedMediaKind = 'image' | 'adult_video';

export interface MediaTokenPayload {
  sub: string;
  resourceId: string;
  kind: ProtectedMediaKind;
  exp: number;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signMediaAccessToken(
  db: any,
  env: any,
  params: { sub: string; resourceId: string; kind: ProtectedMediaKind; ttlSec?: number }
): Promise<string> {
  const secret = await getMediaSigningSecret(db, env);
  const ttl = Math.max(60, Math.min(86_400, Number(params.ttlSec || 3600)));
  const payload: MediaTokenPayload = {
    sub: params.sub,
    resourceId: params.resourceId,
    kind: params.kind,
    exp: Math.floor(Date.now() / 1000) + ttl,
  };
  const encodedPayload = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(encodedPayload)));
  return `${encodedPayload}.${toBase64Url(sig)}`;
}

export async function verifyMediaAccessToken(
  db: any,
  env: any,
  token: string | null | undefined,
  expectedKind: ProtectedMediaKind,
  expectedResourceId: string
): Promise<{ valid: boolean; payload?: MediaTokenPayload }> {
  if (!token || typeof token !== 'string' || !token.includes('.')) {
    return { valid: false };
  }
  const [encodedPayload, encodedSig] = token.split('.');
  if (!encodedPayload || !encodedSig) return { valid: false };

  try {
    const secret = await getMediaSigningSecret(db, env);
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(encodedSig);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(encodedPayload)
    );
    if (!ok) return { valid: false };

    const jsonStr = new TextDecoder().decode(fromBase64Url(encodedPayload));
    const payload = JSON.parse(jsonStr) as MediaTokenPayload;
    if (
      !payload ||
      payload.kind !== expectedKind ||
      payload.resourceId !== expectedResourceId ||
      !payload.sub ||
      Number(payload.exp || 0) < Math.floor(Date.now() / 1000)
    ) {
      return { valid: false };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false };
  }
}

export function extractImageIdFromUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = String(url).trim();
  const match = trimmed.match(/^\/api\/image\/([^?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function buildSignedImageUrl(
  db: any,
  env: any,
  urlOrId: string | null | undefined,
  viewerUid: string,
  ttlSec: number = 3600
): Promise<string | null> {
  if (!urlOrId) return null;
  const s = String(urlOrId).trim();
  if (!s) return null;
  const imageId = s.startsWith('/api/image/') ? extractImageIdFromUrl(s) : s.startsWith('img_') ? s : null;
  if (!imageId) return s;
  const token = await signMediaAccessToken(db, env, {
    sub: viewerUid,
    resourceId: imageId,
    kind: 'image',
    ttlSec,
  });
  return `/api/image/${encodeURIComponent(imageId)}?vt=${encodeURIComponent(token)}`;
}
