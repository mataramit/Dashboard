import { proxyGoogleDriveMedia } from '../server/gdriveMediaProxy';
import type { SignageMediaItem } from '../src/types';
import { AstonHubDO } from './hubDo';
import {
  handlePmsStatus,
  handleTranscribe,
  handleTranslate,
  handleTranslateAuto,
  handleTts,
  handleVoiceTurn,
} from './translator';
import type { Env } from './types';

export { AstonHubDO };

const PROVISION_SCRIPT = `#!/usr/bin/env bash
# DisplayGrid Hotel Google TV Bulk Provisioning Script (ADB over LAN)
# Pre-configured for https://astonim.my.id
# Usage: ./provision-hotel-tv.sh <TV_IP_ADDRESS> <PAIRING_CODE>
# Example: ./provision-hotel-tv.sh 192.168.50.101 A8K2P9

set -e
TV_IP="$1"
PAIRING_CODE="$2"
APK_PATH="./DisplayGridAgent.apk"

if [ -z "$TV_IP" ]; then
  echo "Usage: $0 <TV_IP_ADDRESS> [PAIRING_CODE]"
  exit 1
fi

echo "[1/4] Connecting to Google TV via ADB ($TV_IP:5555)..."
adb connect "\${TV_IP}:5555"

echo "[2/4] Installing DisplayGrid TV Agent APK..."
if [ -f "$APK_PATH" ]; then
  adb -s "\${TV_IP}:5555" install -r "$APK_PATH"
else
  echo "Notice: Place compiled DisplayGridAgent.apk next to this script for APK install."
fi

echo "[3/4] Granting Device Owner privilege (enables silent uninstall, Wi-Fi lock, settings lock)..."
adb -s "\${TV_IP}:5555" shell dpm set-device-owner com.displaygrid.agent/.DisplayGridDeviceAdmin || true

echo "[4/4] Launching DisplayGrid Kiosk Player..."
adb -s "\${TV_IP}:5555" shell am start -n com.displaygrid.agent/.MainActivity --es pairingCode "$PAIRING_CODE" --ez initLocalAdb true
echo "Done. Check DisplayGrid Console to verify live heartbeat."
`;

async function serveDownloadAsset(
  env: Env,
  originUrl: URL,
  assetFile: string,
  downloadName: string,
  contentType: string
): Promise<Response> {
  const assetUrl = new URL(originUrl.toString());
  assetUrl.pathname = `/downloads/${assetFile}`;
  assetUrl.search = '';
  const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString()));
  if (!assetRes.ok) {
    return jsonResponse(
      { error: `File ${downloadName} belum tersedia di bundle.` },
      404
    );
  }
  return new Response(assetRes.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${downloadName}"`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}

const IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const VIDEO_MIME_TO_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.mp4',
  '.webm',
  '.mov',
]);

const MAX_UPLOAD_SIZE_BYTES = 150 * 1024 * 1024;
const MAX_UPLOAD_FILES = 20;

let doQuotaBlockedUntil = 0;

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function getHubStub(env: Env): DurableObjectStub {
  const id = env.ASTON_HUB.idFromName('aston-inn-mataram-main');
  return env.ASTON_HUB.get(id);
}

function parseByteRange(
  rangeHeader: string | null,
  totalSize: number
): { offset: number; length: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice('bytes='.length).split(',')[0].trim();
  const [rawStart, rawEnd] = spec.split('-');
  if (rawStart === '' && rawEnd) {
    const suffixLen = Number(rawEnd);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return null;
    const length = Math.min(totalSize, suffixLen);
    return { offset: Math.max(0, totalSize - length), length };
  }
  const start = Number(rawStart);
  const end = rawEnd ? Number(rawEnd) : totalSize - 1;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return null;
  }
  const clampedEnd = Math.min(end, totalSize - 1);
  return { offset: start, length: clampedEnd - start + 1 };
}

async function handleSignageUpload(
  request: Request,
  env: Env
): Promise<Response> {
  const stub = getHubStub(env);
  const authCheckUrl = new URL(request.url);
  authCheckUrl.pathname = '/_internal/auth/check';
  authCheckUrl.search = '?permission=signage';

  const authCheckHeaders = new Headers();
  for (const key of [
    'authorization',
    'cookie',
    'origin',
    'referer',
    'x-requested-with',
    'x-forwarded-host',
    'host',
  ]) {
    const val = request.headers.get(key);
    if (val) authCheckHeaders.set(key, val);
  }

  const authRes = await stub.fetch(
    new Request(authCheckUrl.toString(), {
      method: 'GET',
      headers: authCheckHeaders,
    })
  );
  if (!authRes.ok) {
    return authRes;
  }

  if (!env.SIGNAGE_BUCKET) {
    return jsonResponse(
      {
        error:
          'Cloudflare R2 tidak diaktifkan. Silakan unggah media melalui Google Drive di panel Digital Signage.',
      },
      503
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return jsonResponse(
      { error: 'Format upload multipart tidak valid.' },
      400
    );
  }

  const rawFiles = formData.getAll('files');
  const files = rawFiles.filter(
    (entry): entry is File =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as File).arrayBuffer === 'function'
  );

  if (files.length === 0) {
    return jsonResponse(
      { error: 'Pilih minimal satu foto atau video.' },
      400
    );
  }
  if (files.length > MAX_UPLOAD_FILES) {
    return jsonResponse(
      { error: 'Maksimal 20 file dalam satu kali upload.' },
      400
    );
  }

  for (const file of files) {
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      return jsonResponse(
        { error: 'Ukuran file terlalu besar. Maksimal 150 MB per file.' },
        400
      );
    }
    const isMimeAllowed =
      Boolean(IMAGE_MIME_TO_EXT[file.type]) ||
      Boolean(VIDEO_MIME_TO_EXT[file.type]);
    const dotIdx = (file.name || '').lastIndexOf('.');
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    const isExtAllowed = !ext || ALLOWED_EXTENSIONS.has(ext);
    if (!isMimeAllowed || !isExtAllowed) {
      return jsonResponse(
        {
          error:
            'Format file tidak didukung. Gunakan foto (JPG, PNG, WEBP, GIF) atau video (MP4, WEBM, MOV).',
        },
        400
      );
    }
  }

  const items: SignageMediaItem[] = [];
  for (const file of files) {
    const dotIdx = (file.name || '').lastIndexOf('.');
    const origExt = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : '';
    const mimeExt =
      IMAGE_MIME_TO_EXT[file.type] || VIDEO_MIME_TO_EXT[file.type] || '';
    const safeExt =
      mimeExt || (ALLOWED_EXTENSIONS.has(origExt) ? origExt : '.bin');
    const storedName = `${Date.now()}-${crypto.randomUUID().slice(0, 12)}${safeExt}`;

    await env.SIGNAGE_BUCKET.put(storedName, file.stream(), {
      httpMetadata: {
        contentType: file.type || 'application/octet-stream',
        cacheControl: 'public, max-age=3600',
      },
    });

    const baseName = (file.name || storedName).split(/[/\\]/).pop() || storedName;
    items.push({
      id: `med-${crypto.randomUUID().slice(0, 8)}`,
      type: VIDEO_MIME_TO_EXT[file.type] ? 'video' : 'image',
      url: `/uploads/${storedName}`,
      originalName: baseName.slice(0, 120),
      mimeType: file.type || 'application/octet-stream',
    });
  }

  return jsonResponse({ items }, 201);
}

async function handleUploadsGet(
  request: Request,
  env: Env,
  pathname: string
): Promise<Response> {
  if (!env.SIGNAGE_BUCKET) {
    return jsonResponse({ error: 'Media tidak ditemukan.' }, 404);
  }
  const rawName = decodeURIComponent(pathname.slice('/uploads/'.length));
  if (
    !rawName ||
    rawName.includes('/') ||
    rawName.includes('\\') ||
    rawName.includes('..')
  ) {
    return jsonResponse({ error: 'Media tidak ditemukan.' }, 404);
  }

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const head = await env.SIGNAGE_BUCKET.head(rawName);
    if (!head) {
      return jsonResponse({ error: 'Media tidak ditemukan.' }, 404);
    }
    const parsedRange = parseByteRange(rangeHeader, head.size);
    if (!parsedRange) {
      return new Response('Requested Range Not Satisfiable', {
        status: 416,
        headers: { 'Content-Range': `bytes */${head.size}` },
      });
    }
    const obj = await env.SIGNAGE_BUCKET.get(rawName, { range: parsedRange });
    if (!obj) {
      return jsonResponse({ error: 'Media tidak ditemukan.' }, 404);
    }
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set('Accept-Ranges', 'bytes');
    headers.set(
      'Content-Range',
      `bytes ${parsedRange.offset}-${
        parsedRange.offset + parsedRange.length - 1
      }/${head.size}`
    );
    headers.set('Content-Length', String(parsedRange.length));
    if (!headers.has('Cache-Control')) {
      headers.set('Cache-Control', 'public, max-age=3600');
    }
    return new Response(obj.body, { status: 206, headers });
  }

  const obj = await env.SIGNAGE_BUCKET.get(rawName);
  if (!obj) {
    return jsonResponse({ error: 'Media tidak ditemukan.' }, 404);
  }
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', String(obj.size));
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'public, max-age=3600');
  }
  return new Response(request.method === 'HEAD' ? null : obj.body, {
    status: 200,
    headers,
  });
}

async function handleGoogleDriveMediaGet(
  request: Request,
  rawFileId: string
): Promise<Response> {
  return proxyGoogleDriveMedia(request, rawFileId);
}

const SPEEDTEST_MAX_BYTES = 25 * 1024 * 1024;
const SPEEDTEST_CHUNK_BYTES = 64 * 1024;
let speedtestChunkCache: Uint8Array | null = null;

function getSpeedtestRandomChunk(): Uint8Array {
  if (speedtestChunkCache) return speedtestChunkCache;
  const buf = new Uint8Array(SPEEDTEST_CHUNK_BYTES);
  let state = 0x9e3779b9;
  for (let i = 0; i < buf.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    buf[i] = state & 0xff;
  }
  speedtestChunkCache = buf;
  return buf;
}

function handleSpeedtestPing(request: Request): Response {
  const cf = (request as Request & { cf?: Record<string, unknown> }).cf;
  const payload = {
    ok: true,
    runtime: 'cloudflare-workers',
    serverTime: Date.now(),
    colo: typeof cf?.colo === 'string' ? cf.colo : null,
    city: typeof cf?.city === 'string' ? cf.city : null,
    country: typeof cf?.country === 'string' ? cf.country : null,
    asn: typeof cf?.asn === 'number' ? cf.asn : null,
    isp: typeof cf?.asOrganization === 'string' ? cf.asOrganization : null,
    clientIp:
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      null,
  };
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

function handleSpeedtestDownload(url: URL): Response {
  const requested = Number(url.searchParams.get('bytes'));
  const totalBytes = Number.isFinite(requested)
    ? Math.max(0, Math.min(SPEEDTEST_MAX_BYTES, Math.floor(requested)))
    : 4 * 1024 * 1024;

  const chunk = getSpeedtestRandomChunk();
  let remaining = totalBytes;

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (remaining <= 0) {
        controller.close();
        return;
      }
      const nextSize = Math.min(remaining, chunk.byteLength);
      controller.enqueue(nextSize === chunk.byteLength ? chunk : chunk.subarray(0, nextSize));
      remaining -= nextSize;
    },
  });

  return new Response(totalBytes === 0 ? new Uint8Array(0) : stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(totalBytes),
      'Cache-Control': 'no-store, no-transform',
      Pragma: 'no-cache',
    },
  });
}

async function handleSpeedtestUpload(request: Request): Promise<Response> {
  let receivedBytes = 0;
  if (request.body) {
    const reader = request.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        receivedBytes += value.byteLength;
        if (receivedBytes > SPEEDTEST_MAX_BYTES) {
          await reader.cancel().catch(() => {});
          return new Response(
            JSON.stringify({ error: 'Ukuran payload melebihi batas 25 MB.' }),
            {
              status: 413,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'no-store',
              },
            }
          );
        }
      }
    }
  }
  return new Response(
    JSON.stringify({
      ok: true,
      receivedBytes,
      serverTime: Date.now(),
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext
  ): Promise<Response> {
    const rawUrl = new URL(request.url);
    const originalPathname = rawUrl.pathname;
    const pathname =
      originalPathname === '/ris' || originalPathname === '/ris/'
        ? '/'
        : originalPathname.startsWith('/ris/')
          ? originalPathname.slice('/ris'.length)
          : originalPathname;
    const url = new URL(rawUrl.toString());
    url.pathname = pathname;
    const routedRequest =
      pathname === originalPathname
        ? request
        : new Request(url.toString(), request);
    const method = request.method.toUpperCase();

    // 1. Edge Stateless Health, AssetLinks, PMS & Speedtest Check
    if (pathname === '/api/health' && method === 'GET') {
      return jsonResponse({ ok: true, runtime: 'cloudflare-workers' });
    }
    if (pathname === '/.well-known/assetlinks.json' && method === 'GET') {
      const raw = String(env.ANDROID_APP_SHA256_FINGERPRINTS || '').trim();
      const fingerprints = raw
        .split(/[\s,;]+/)
        .map((s) => s.trim().toUpperCase())
        .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
      const payload =
        fingerprints.length > 0
          ? [
              {
                relation: ['delegate_permission/common.handle_all_urls'],
                target: {
                  namespace: 'android_app',
                  package_name: 'com.astonmataram.wifi',
                  sha256_cert_fingerprints: fingerprints,
                },
              },
            ]
          : [];
      return jsonResponse(payload, 200, { 'Cache-Control': 'public, max-age=300' });
    }
    if (pathname === '/api/pms-status' && method === 'GET') {
      return handlePmsStatus();
    }
    if (pathname === '/api/speedtest/ping' && (method === 'GET' || method === 'HEAD')) {
      return handleSpeedtestPing(routedRequest);
    }
    if (pathname === '/api/speedtest/download' && method === 'GET') {
      return handleSpeedtestDownload(url);
    }
    if (pathname === '/api/speedtest/upload' && method === 'POST') {
      return handleSpeedtestUpload(routedRequest);
    }

    // 2. Edge Stateless Translation / Voice / TTS
    if (pathname === '/api/translate' && method === 'POST') {
      return handleTranslate(routedRequest, env);
    }
    if (pathname === '/api/translate-auto' && method === 'POST') {
      return handleTranslateAuto(routedRequest, env);
    }
    if (pathname === '/api/voice-turn' && method === 'POST') {
      return handleVoiceTurn(routedRequest, env);
    }
    if (pathname === '/api/transcribe' && method === 'POST') {
      return handleTranscribe(routedRequest, env);
    }
    if (pathname === '/api/tts' && method === 'GET') {
      return handleTts(url);
    }

    // 3. Edge Stateless DisplayGrid TV Provisioning Scripts

    if (pathname === '/api/agent/download/provision-script' && method === 'GET') {
      return new Response(PROVISION_SCRIPT, {
        status: 200,
        headers: {
          'Content-Type': 'text/x-shellscript; charset=utf-8',
          'Content-Disposition':
            'attachment; filename="provision-hotel-tv.sh"',
        },
      });
    }

    if (pathname === '/api/agent/download/android-project-zip' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'DisplayGridAgent-AndroidProject.zip',
        'DisplayGridAgent-AndroidProject.zip',
        'application/zip'
      );
    }

    if (pathname === '/api/agent/download/android-agent' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'AgentForegroundService.kt',
        'AgentForegroundService.kt',
        'text/plain; charset=utf-8'
      );
    }

    if (pathname === '/api/agent/download/provision-bat' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'provision-tv-adb.bat',
        'provision-tv-adb.bat',
        'application/bat; charset=utf-8'
      );
    }

    if (pathname === '/api/agent/download/lan-relay' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'hotel-adb-relay.mjs',
        'hotel-adb-relay.mjs',
        'application/javascript; charset=utf-8'
      );
    }

    if (pathname === '/api/agent/download/start-relay-bat' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'start-adb-relay.bat',
        'start-adb-relay.bat',
        'application/bat; charset=utf-8'
      );
    }

    if (pathname === '/api/agent/download/start-grid-bat' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'start-displaygrid.bat',
        'start-displaygrid.bat',
        'application/bat; charset=utf-8'
      );
    }

    if (pathname === '/api/agent/download/start-tunnel-bat' && method === 'GET') {
      return serveDownloadAsset(
        env,
        url,
        'start-public-tunnel.bat',
        'start-public-tunnel.bat',
        'application/bat; charset=utf-8'
      );
    }

    // 4. Digital Signage Media Serving (Google Drive Proxy + Optional R2 Fallback)
    if (
      pathname.startsWith('/api/signage/gdrive/') &&
      (method === 'GET' || method === 'HEAD')
    ) {
      const rawFileId = pathname.slice('/api/signage/gdrive/'.length);
      return handleGoogleDriveMediaGet(routedRequest, rawFileId);
    }

    if (pathname === '/api/signage/upload' && method === 'POST') {
      return handleSignageUpload(routedRequest, env);
    }

    if (
      pathname.startsWith('/uploads/') &&
      (method === 'GET' || method === 'HEAD')
    ) {
      return handleUploadsGet(routedRequest, env, pathname);
    }

    // 5. Stateful Hubs routed to AstonHubDO (SSE, Fleet, Signage, Auth, Users)
    if (pathname.startsWith('/api/')) {
      const nowMs = Date.now();
      if (nowMs < doQuotaBlockedUntil) {
        return jsonResponse(
          {
            error:
              'Kuota gratis Cloudflare Durable Objects (100.000 request/hari) sedang habis. Kuota akan reset otomatis pukul 08:00 WITA (00:00 UTC), atau upgrade ke Cloudflare Workers Paid ($5/bulan) agar langsung aktif kembali.',
            code: 'DO_QUOTA_EXCEEDED',
          },
          429,
          { 'Retry-After': '300' }
        );
      }

      // Edge-cache public signage playlist lookups so TV refreshes don't wake AstonHubDO
      const isPublicSignageScreen =
        method === 'GET' && pathname.startsWith('/api/signage/screen/');
      const edgeCache =
        isPublicSignageScreen && typeof caches !== 'undefined'
          ? (caches as unknown as { default: Cache }).default
          : null;
      const cacheKey = isPublicSignageScreen
        ? new Request(new URL(pathname, url.origin).toString(), { method: 'GET' })
        : null;

      if (edgeCache && cacheKey) {
        const cached = await edgeCache.match(cacheKey).catch(() => undefined);
        if (cached) {
          return cached;
        }
      }

      try {
        const doResponse = await getHubStub(env).fetch(routedRequest);
        if (edgeCache && cacheKey && doResponse.ok) {
          const cacheHeaders = new Headers(doResponse.headers);
          cacheHeaders.set('Cache-Control', 'public, max-age=45, s-maxage=45');
          const finalRes = new Response(doResponse.body, {
            status: doResponse.status,
            headers: cacheHeaders,
          });
          ctx.waitUntil(edgeCache.put(cacheKey, finalRes.clone()).catch(() => {}));
          return finalRes;
        }
        return doResponse;
      } catch (err) {
        const message =
          err instanceof Error
            ? `${err.name}: ${err.message}`.slice(0, 220)
            : 'Internal Durable Object error';
        console.error('[worker] AstonHubDO fetch failed:', message);
        const lower = message.toLowerCase();
        if (
          lower.includes('exceeded allowed volume') ||
          lower.includes('free tier') ||
          lower.includes('durable objects')
        ) {
          doQuotaBlockedUntil = Date.now() + 60_000;
          return jsonResponse(
            {
              error:
                'Kuota gratis Cloudflare Durable Objects (100.000 request/hari) sedang habis. Kuota akan reset otomatis pukul 08:00 WITA (00:00 UTC), atau upgrade ke Cloudflare Workers Paid ($5/bulan) agar langsung aktif kembali.',
              code: 'DO_QUOTA_EXCEEDED',
            },
            429,
            { 'Retry-After': '300' }
          );
        }
        return jsonResponse(
          {
            error: `Backend Durable Object error (${message}).`,
            code: 'DO_FETCH_ERROR',
          },
          500
        );
      }
    }

    // 5b. Direct APK downloads (/download/*.apk and /Download/*.apk) with proper MIME & real 404
    if (
      /^\/(?:download|Download)\/[^/]+\.apk$/i.test(pathname) &&
      (method === 'GET' || method === 'HEAD')
    ) {
      let apkRes = await env.ASSETS.fetch(routedRequest);
      let contentType = (apkRes.headers.get('content-type') || '').toLowerCase();
      if (!apkRes.ok || contentType.includes('text/html')) {
        const altUrl = new URL(url.toString());
        altUrl.pathname = pathname.startsWith('/download/')
          ? pathname.replace('/download/', '/Download/')
          : pathname.replace('/Download/', '/download/');
        apkRes = await env.ASSETS.fetch(new Request(altUrl.toString(), { method }));
        contentType = (apkRes.headers.get('content-type') || '').toLowerCase();
      }
      if (!apkRes.ok || contentType.includes('text/html')) {
        return new Response('File APK tidak ditemukan di folder public/download/ atau public/Download/.', {
          status: 404,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
      const rawName = decodeURIComponent(pathname.split('/').pop() || 'app.apk');
      const safeName = rawName.replace(/[^a-zA-Z0-9._ -]/g, '_');
      const headers = new Headers(apkRes.headers);
      headers.set('Content-Type', 'application/vnd.android.package-archive');
      headers.set('Content-Disposition', `attachment; filename="${safeName}"`);
      headers.set('Cache-Control', 'no-cache');
      return new Response(method === 'HEAD' ? null : apkRes.body, {
        status: apkRes.status,
        headers,
      });
    }

    // 6. Frontend Static Assets & SPA Routing Fallback
    return env.ASSETS.fetch(routedRequest);
  },
};
