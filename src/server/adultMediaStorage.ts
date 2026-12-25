// Adult-Content-Compliant Private Video Storage & Protected Range Streaming Engine
// NEVER uses Cloudinary. NEVER exposes raw/public bucket URLs or filesystem paths to clients.
// Supports Cloudflare R2 bindings (PROOFS / PROOF_STORAGE) in production and confined `.private-adult-media` in local Node dev.

export const MAX_ADULT_VIDEO_SIZE_BYTES = 250 * 1024 * 1024; // 250MB

const VIDEO_EXT_MIME: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

export function validateAdultVideoInput(params: {
  fileName?: string;
  fileType?: string;
  fileSize?: number;
}): { valid: boolean; ext?: string; mime?: string; error?: string } {
  const name = String(params.fileName || '').trim().toLowerCase();
  const mime = String(params.fileType || '').trim().toLowerCase();
  const ext = name.includes('.') ? name.split('.').pop() || '' : '';

  const extAllowed = ext in VIDEO_EXT_MIME;
  const mimeAllowed = mime ? ALLOWED_VIDEO_MIMES.has(mime) : false;

  if (!extAllowed && !mimeAllowed) {
    return { valid: false, error: 'Only MP4, WEBM, or MOV video files are supported.' };
  }
  if (mime && !mimeAllowed) {
    return { valid: false, error: `Unsupported video MIME type (${mime}). Use MP4, WEBM, or MOV.` };
  }

  const size = Number(params.fileSize || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: 'Video file must not be empty.' };
  }
  if (size > MAX_ADULT_VIDEO_SIZE_BYTES) {
    return { valid: false, error: 'Maximum adult video upload size is 250MB.' };
  }

  const resolvedExt = extAllowed ? ext : mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : 'mp4';
  const resolvedMime = VIDEO_EXT_MIME[resolvedExt] || 'video/mp4';
  return { valid: true, ext: resolvedExt, mime: resolvedMime };
}

export function hasValidVideoMagicBytes(bytes: Uint8Array, ext: string): boolean {
  if (bytes.length < 12) return false;
  // MP4 / MOV: ISO Base Media (`ftyp` at offset 4)
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return true;
  }
  // WEBM / Matroska EBML header: 1A 45 DF A3
  if (
    ext === 'webm' &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return true;
  }
  return false;
}

function getR2Bucket(env: any): any | null {
  return env?.PROOFS || env?.PROOF_STORAGE || null;
}

function getSafeFileNameFromKey(rawKey: string): string | null {
  const clean = rawKey.replace(/^priv:\/\//, '').replace(/^r2:\/\/adult-videos\//, '');
  if (!/^[a-zA-Z0-9_-]+\.(mp4|webm|mov)$/.test(clean)) {
    return null;
  }
  return clean;
}

function getNodeBuiltins(): { fs: any; path: any } | null {
  try {
    const getBuiltin = (typeof process !== 'undefined' && (process as any).getBuiltinModule)
      ? (process as any).getBuiltinModule.bind(process)
      : null;
    if (getBuiltin) {
      const fs = getBuiltin('node:fs/promises');
      const path = getBuiltin('node:path');
      if (fs && path) return { fs, path };
    }
  } catch {}
  return null;
}

export async function storeProtectedAdultVideo(
  env: any,
  params: { bytes: Uint8Array; ext: string; mime: string }
): Promise<{ ok: boolean; mediaKey?: string; hostingProvider?: string; error?: string }> {
  const safeId = `adv_${crypto.randomUUID().replace(/-/g, '')}.${params.ext}`;
  const r2 = getR2Bucket(env);

  if (r2 && typeof r2.put === 'function') {
    const objectKey = `adult-videos/${safeId}`;
    await r2.put(objectKey, params.bytes, {
      httpMetadata: {
        contentType: params.mime,
        cacheControl: 'private, no-store',
      },
    });
    return {
      ok: true,
      mediaKey: `r2://${objectKey}`,
      hostingProvider: 'private_r2_stream',
    };
  }

  // Local Node.js dev fallback (strictly confined outside public/ & dist/)
  const nodeBuiltins = getNodeBuiltins();
  if (nodeBuiltins) {
    try {
      const { fs, path } = nodeBuiltins;
      const baseDir = path.resolve(process.cwd(), '.private-adult-media');
      await fs.mkdir(baseDir, { recursive: true });
      const targetPath = path.resolve(baseDir, safeId);
      if (!targetPath.startsWith(baseDir + path.sep)) {
        return { ok: false, error: 'Invalid media target path.' };
      }
      await fs.writeFile(targetPath, params.bytes);
      return {
        ok: true,
        mediaKey: `priv://${safeId}`,
        hostingProvider: 'private_node_stream',
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Could not persist protected video locally.' };
    }
  }

  return {
    ok: false,
    error: 'Private adult-video R2 bucket binding (PROOFS / PROOF_STORAGE) is not configured.',
  };
}

function parseRangeHeader(rangeHeader: string | null, totalSize: number): { start: number; end: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.replace('bytes=', '').split(',')[0]?.trim();
  if (!spec) return null;
  const [startStr, endStr] = spec.split('-');
  let start = startStr ? Number.parseInt(startStr, 10) : 0;
  let end = endStr ? Number.parseInt(endStr, 10) : totalSize - 1;
  if (!Number.isFinite(start) || start < 0) start = 0;
  if (!Number.isFinite(end) || end >= totalSize) end = totalSize - 1;
  if (start > end || start >= totalSize) return null;
  return { start, end };
}

export async function streamProtectedAdultVideo(
  request: Request,
  env: any,
  protectedKey: string
): Promise<Response> {
  const keyStr = String(protectedKey || '').trim();
  const extMatch = keyStr.match(/\.(mp4|webm|mov)$/i);
  const mime = VIDEO_EXT_MIME[(extMatch?.[1] || 'mp4').toLowerCase()] || 'video/mp4';
  const rangeHeader = request.headers.get('Range') || request.headers.get('range');

  const securityHeaders: Record<string, string> = {
    'Content-Type': mime,
    'Cache-Control': 'private, no-store, no-cache, must-revalidate',
    'Content-Disposition': 'inline',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
  };

  if (keyStr.startsWith('r2://')) {
    const r2 = getR2Bucket(env);
    const objectKey = keyStr.slice('r2://'.length);
    if (!r2 || typeof r2.get !== 'function' || !objectKey.startsWith('adult-videos/')) {
      return new Response(JSON.stringify({ success: false, error: 'Protected media object unavailable.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const headObj = await r2.head(objectKey);
    if (!headObj) {
      return new Response(JSON.stringify({ success: false, error: 'Protected video file not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const totalSize = Number(headObj.size || 0);
    const parsedRange = parseRangeHeader(rangeHeader, totalSize);
    if (parsedRange) {
      const length = parsedRange.end - parsedRange.start + 1;
      const obj = await r2.get(objectKey, { range: { offset: parsedRange.start, length } });
      if (!obj?.body) {
        return new Response(null, { status: 416 });
      }
      return new Response(obj.body, {
        status: 206,
        headers: {
          ...securityHeaders,
          'Content-Range': `bytes ${parsedRange.start}-${parsedRange.end}/${totalSize}`,
          'Content-Length': String(length),
        },
      });
    }

    const fullObj = await r2.get(objectKey);
    if (!fullObj?.body) {
      return new Response(JSON.stringify({ success: false, error: 'Protected video unavailable.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(fullObj.body, {
      status: 200,
      headers: {
        ...securityHeaders,
        'Content-Length': String(totalSize),
      },
    });
  }

  if (keyStr.startsWith('priv://')) {
    const safeName = getSafeFileNameFromKey(keyStr);
    const nodeBuiltins = getNodeBuiltins();
    if (!safeName || !nodeBuiltins) {
      return new Response(JSON.stringify({ success: false, error: 'Protected video unavailable.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const { fs, path } = nodeBuiltins;
    const baseDir = path.resolve(process.cwd(), '.private-adult-media');
    const filePath = path.resolve(baseDir, safeName);
    if (!filePath.startsWith(baseDir + path.sep)) {
      return new Response(JSON.stringify({ success: false, error: 'Forbidden.' }), { status: 403 });
    }

    const stat = await fs.stat(filePath).catch(() => null);
    if (!stat || !stat.isFile()) {
      return new Response(JSON.stringify({ success: false, error: 'Protected video file not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const totalSize = stat.size;
    const parsedRange = parseRangeHeader(rangeHeader, totalSize);
    const fileBuf = await fs.readFile(filePath);

    if (parsedRange) {
      const slice = fileBuf.subarray(parsedRange.start, parsedRange.end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: {
          ...securityHeaders,
          'Content-Range': `bytes ${parsedRange.start}-${parsedRange.end}/${totalSize}`,
          'Content-Length': String(slice.length),
        },
      });
    }

    return new Response(new Uint8Array(fileBuf), {
      status: 200,
      headers: {
        ...securityHeaders,
        'Content-Length': String(totalSize),
      },
    });
  }

  return new Response(JSON.stringify({ success: false, error: 'Unsupported protected media key.' }), {
    status: 404,
    headers: { 'Content-Type': 'application/json' },
  });
}
