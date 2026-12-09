import {
  buildCrossPlatformAgentMjs,
  buildWindowsAgentBat,
} from '../server/remoteControlAgentGenerator';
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
# Pre-configured for https://aston-inn-mataram-dashboard.mataramit.workers.dev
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

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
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

const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

async function handleGoogleDriveMediaGet(
  request: Request,
  rawFileId: string
): Promise<Response> {
  const fileId = decodeURIComponent(rawFileId).trim();
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    return jsonResponse({ error: 'ID media Google Drive tidak valid.' }, 400);
  }

  const upstreamHeaders = new Headers({
    'User-Agent': 'AstonInnMataramSignage/1.0',
  });
  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    upstreamHeaders.set('Range', rangeHeader);
  }

  const downloadUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
  let upstream = await fetch(downloadUrl, {
    method: request.method === 'HEAD' ? 'HEAD' : 'GET',
    headers: upstreamHeaders,
    redirect: 'follow',
  }).catch(() => null);

  let contentType = upstream?.headers.get('content-type') || '';
  if (!upstream || !upstream.ok || contentType.includes('text/html')) {
    const lh3Url = `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=s2048`;
    const fallbackRes = await fetch(lh3Url, {
      method: request.method === 'HEAD' ? 'HEAD' : 'GET',
      headers: { 'User-Agent': 'AstonInnMataramSignage/1.0' },
      redirect: 'follow',
    }).catch(() => null);

    const fallbackType = fallbackRes?.headers.get('content-type') || '';
    if (fallbackRes && fallbackRes.ok && !fallbackType.includes('text/html')) {
      upstream = fallbackRes;
      contentType = fallbackType;
    } else {
      return jsonResponse(
        {
          error:
            'Media Google Drive tidak ditemukan atau belum dibagikan untuk publik.',
        },
        404
      );
    }
  }

  const headers = new Headers();
  headers.set('Content-Type', contentType || 'application/octet-stream');
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) {
    headers.set('Content-Range', contentRange);
  }
  headers.set(
    'Accept-Ranges',
    upstream.headers.get('accept-ranges') || 'bytes'
  );
  headers.set('Cache-Control', 'public, max-age=86400');
  headers.set('Access-Control-Allow-Origin', '*');

  return new Response(request.method === 'HEAD' ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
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

    // 1. Edge Stateless Health & PMS Check
    if (pathname === '/api/health' && method === 'GET') {
      return jsonResponse({ ok: true, runtime: 'cloudflare-workers' });
    }
    if (pathname === '/api/pms-status' && method === 'GET') {
      return handlePmsStatus();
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

    // 3. Edge Stateless Remote PC Agents & WebRTC ICE Config
    if (pathname === '/api/ice-config' && method === 'GET') {
      const iceServers: Array<Record<string, unknown>> = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ];
      if (env.TURN_URL && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
        iceServers.push({
          urls: env.TURN_URL,
          username: env.TURN_USERNAME,
          credential: env.TURN_CREDENTIAL,
        });
      }
      return jsonResponse({ iceServers });
    }

    if (pathname === '/api/remote-agent/windows' && method === 'GET') {
      return new Response(buildWindowsAgentBat(), {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition':
            'attachment; filename="Aston-Remote-Control-Agent.bat"',
        },
      });
    }

    if (pathname === '/api/remote-agent/node' && method === 'GET') {
      return new Response(buildCrossPlatformAgentMjs(), {
        status: 200,
        headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Content-Disposition':
            'attachment; filename="aston-remote-agent.mjs"',
        },
      });
    }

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

    // 5. Stateful Hubs routed to AstonHubDO (WebSocket /ws, SSE, Fleet, Signage, Auth, Users)
    if (
      pathname === '/ws' ||
      pathname === '/ws/' ||
      pathname === '/auth/callback' ||
      pathname === '/auth/callback/' ||
      pathname.startsWith('/api/')
    ) {
      return getHubStub(env).fetch(routedRequest);
    }

    // 6. Frontend Static Assets & SPA Routing Fallback
    return env.ASSETS.fetch(routedRequest);
  },
};
