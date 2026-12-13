const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{10,120}$/;

const EXT_TO_MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function extractDriveConfirmUrl(html: string, fallbackFileId: string): string | null {
  // Match Google Drive virus-scan / large-file download confirmation form
  const formMatch = html.match(
    /<form[^>]*id=["']download-form["'][^>]*action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i
  ) || html.match(/<form[^>]*action=["']([^"']*drive\.usercontent\.google\.com[^"']*)["'][^>]*>([\s\S]*?)<\/form>/i);

  if (formMatch) {
    const rawAction = decodeHtmlEntities(formMatch[1]);
    const formBody = formMatch[2] || '';
    try {
      const targetUrl = new URL(rawAction, 'https://drive.usercontent.google.com');
      const inputRegex = /<input[^>]*>/gi;
      let match: RegExpExecArray | null;
      while ((match = inputRegex.exec(formBody)) !== null) {
        const tag = match[0];
        const nameMatch = tag.match(/name=["']([^"']+)["']/i);
        const valueMatch = tag.match(/value=["']([^"']*)["']/i);
        if (nameMatch?.[1]) {
          targetUrl.searchParams.set(
            decodeHtmlEntities(nameMatch[1]),
            decodeHtmlEntities(valueMatch?.[1] || '')
          );
        }
      }
      if (!targetUrl.searchParams.has('id')) {
        targetUrl.searchParams.set('id', fallbackFileId);
      }
      if (!targetUrl.searchParams.has('export')) {
        targetUrl.searchParams.set('export', 'download');
      }
      if (!targetUrl.searchParams.has('confirm')) {
        targetUrl.searchParams.set('confirm', 't');
      }
      return targetUrl.toString();
    } catch {
      // Ignore malformed form action
    }
  }

  // Match confirm link or uuid token directly in HTML as secondary fallback
  const uuidMatch = html.match(/name=["']uuid["'][^>]*value=["']([^"']+)["']/i);
  const confirmMatch = html.match(/name=["']confirm["'][^>]*value=["']([^"']+)["']/i);
  if (uuidMatch?.[1]) {
    const url = new URL('https://drive.usercontent.google.com/download');
    url.searchParams.set('id', fallbackFileId);
    url.searchParams.set('export', 'download');
    url.searchParams.set('confirm', confirmMatch?.[1] || 't');
    url.searchParams.set('uuid', uuidMatch[1]);
    return url.toString();
  }

  return null;
}

function mergeSetCookies(headers: Headers): string | undefined {
  const anyHeaders = headers as Headers & { getSetCookie?: () => string[] };
  let rawCookies: string[] = [];
  if (typeof anyHeaders.getSetCookie === 'function') {
    rawCookies = anyHeaders.getSetCookie();
  } else {
    const single = headers.get('set-cookie');
    if (single) rawCookies = [single];
  }
  if (rawCookies.length === 0) return undefined;
  const pairs = rawCookies
    .map((entry) => entry.split(';')[0]?.trim())
    .filter(Boolean);
  return pairs.length > 0 ? pairs.join('; ') : undefined;
}

function inferMimeFromHeadersAndHints(
  rawContentType: string,
  contentDisposition: string | null,
  hintType: string | null,
  hintMime: string | null
): string {
  const cleanUpstream = rawContentType.split(';')[0].trim().toLowerCase();
  if (
    cleanUpstream &&
    cleanUpstream !== 'application/octet-stream' &&
    cleanUpstream !== 'binary/octet-stream' &&
    (cleanUpstream.startsWith('video/') || cleanUpstream.startsWith('image/'))
  ) {
    return cleanUpstream;
  }

  if (contentDisposition) {
    const filenameMatch =
      contentDisposition.match(/filename\*=UTF-8''([^;\r\n]+)/i) ||
      contentDisposition.match(/filename=["']?([^"';\r\n]+)["']?/i);
    const filename = filenameMatch?.[1] ? decodeURIComponent(filenameMatch[1]).trim().toLowerCase() : '';
    const dotIdx = filename.lastIndexOf('.');
    const ext = dotIdx >= 0 ? filename.slice(dotIdx) : '';
    if (ext && EXT_TO_MIME[ext]) {
      return EXT_TO_MIME[ext];
    }
  }

  if (hintMime && /^(video|image)\/[a-z0-9.+-]+$/i.test(hintMime.trim())) {
    return hintMime.trim().toLowerCase();
  }

  if (hintType === 'video') {
    return 'video/mp4';
  }
  if (hintType === 'image') {
    return 'image/jpeg';
  }

  return rawContentType || 'application/octet-stream';
}

function parseRequestedRange(
  rangeHeader: string | null
): { start: number; end: number | null } | null {
  if (!rangeHeader || !rangeHeader.toLowerCase().startsWith('bytes=')) return null;
  const firstSpec = rangeHeader.slice('bytes='.length).split(',')[0].trim();
  const dashIdx = firstSpec.indexOf('-');
  if (dashIdx === -1) return null;
  const rawStart = firstSpec.slice(0, dashIdx).trim();
  const rawEnd = firstSpec.slice(dashIdx + 1).trim();
  if (!rawStart) return null; // Suffix ranges handled natively by upstream
  const start = Number(rawStart);
  if (!Number.isFinite(start) || start < 0) return null;
  if (!rawEnd) {
    return { start, end: null };
  }
  const end = Number(rawEnd);
  if (!Number.isFinite(end) || end < start) return null;
  return { start, end };
}

async function readUpToBytes(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function fetchDriveDownloadWithConfirm(
  url: string,
  rangeHeader: string | null,
  cookie?: string
): Promise<Response | null> {
  const buildHeaders = (extraCookie?: string): Headers => {
    const h = new Headers({
      'User-Agent': 'AstonInnMataramSignage/1.0',
    });
    if (rangeHeader) {
      h.set('Range', rangeHeader);
    }
    if (extraCookie) {
      h.set('Cookie', extraCookie);
    }
    return h;
  };

  let res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(cookie),
    redirect: 'follow',
  }).catch(() => null);

  if (!res) return null;

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (res.ok && contentType.includes('text/html')) {
    const setCookie = mergeSetCookies(res.headers);
    const html = await res.text().catch(() => '');
    const fileIdMatch = url.match(/[?&]id=([^&]+)/);
    const fileId = fileIdMatch?.[1] ? decodeURIComponent(fileIdMatch[1]) : '';
    const confirmUrl = fileId ? extractDriveConfirmUrl(html, fileId) : null;
    if (confirmUrl) {
      const combinedCookie = [cookie, setCookie].filter(Boolean).join('; ') || undefined;
      const confirmedRes = await fetch(confirmUrl, {
        method: 'GET',
        headers: buildHeaders(combinedCookie),
        redirect: 'follow',
      }).catch(() => null);
      if (confirmedRes) {
        res = confirmedRes;
      }
    }
  }

  return res;
}

export async function proxyGoogleDriveMedia(
  request: Request,
  rawFileId: string
): Promise<Response> {
  const fileId = decodeURIComponent(rawFileId).trim();
  if (!DRIVE_FILE_ID_REGEX.test(fileId)) {
    return jsonError('ID media Google Drive tidak valid.', 400);
  }

  const reqUrl = new URL(request.url);
  const hintType = reqUrl.searchParams.get('type');
  const hintMime = reqUrl.searchParams.get('mime');
  const isVideoHint =
    hintType === 'video' ||
    Boolean(hintMime && hintMime.trim().toLowerCase().startsWith('video/'));

  const isHead = request.method.toUpperCase() === 'HEAD';
  const clientRange = request.headers.get('range');
  // Google Drive download endpoints frequently reject HEAD; probe with 1-byte GET Range instead.
  const effectiveUpstreamRange = isHead ? 'bytes=0-0' : clientRange;

  const primaryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
  let upstream = await fetchDriveDownloadWithConfirm(
    primaryUrl,
    effectiveUpstreamRange
  );

  let upstreamContentType = (upstream?.headers.get('content-type') || '').toLowerCase();

  if (!upstream || !upstream.ok || upstreamContentType.includes('text/html')) {
    if (upstream?.body) {
      void upstream.body.cancel().catch(() => {});
    }
    const secondaryUrl = `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(fileId)}`;
    const secondaryRes = await fetchDriveDownloadWithConfirm(
      secondaryUrl,
      effectiveUpstreamRange
    );
    const secondaryType = (
      secondaryRes?.headers.get('content-type') || ''
    ).toLowerCase();
    if (secondaryRes && secondaryRes.ok && !secondaryType.includes('text/html')) {
      upstream = secondaryRes;
      upstreamContentType = secondaryType;
    } else if (!isVideoHint) {
      if (secondaryRes?.body) {
        void secondaryRes.body.cancel().catch(() => {});
      }
      const lh3Url = `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=s2048`;
      const fallbackRes = await fetch(lh3Url, {
        method: isHead ? 'HEAD' : 'GET',
        headers: { 'User-Agent': 'AstonInnMataramSignage/1.0' },
        redirect: 'follow',
      }).catch(() => null);
      const fallbackType = (
        fallbackRes?.headers.get('content-type') || ''
      ).toLowerCase();
      if (fallbackRes && fallbackRes.ok && !fallbackType.includes('text/html')) {
        upstream = fallbackRes;
        upstreamContentType = fallbackType;
      } else {
        if (fallbackRes?.body) {
          void fallbackRes.body.cancel().catch(() => {});
        }
        return jsonError(
          'Media Google Drive tidak ditemukan atau belum dibagikan untuk publik.',
          404
        );
      }
    } else {
      if (secondaryRes?.body) {
        void secondaryRes.body.cancel().catch(() => {});
      }
      return jsonError(
        'Video Google Drive tidak ditemukan atau belum dibagikan untuk publik.',
        404
      );
    }
  }

  const contentDisposition = upstream.headers.get('content-disposition');
  const resolvedContentType = inferMimeFromHeadersAndHints(
    upstreamContentType,
    contentDisposition,
    hintType,
    hintMime
  );

  const headers = new Headers();
  headers.set('Content-Type', resolvedContentType);
  headers.set('Content-Disposition', 'inline');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Vary', 'Range');
  headers.set('Cache-Control', 'public, max-age=3600');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Headers', 'Range');
  headers.set(
    'Access-Control-Expose-Headers',
    'Content-Length, Content-Range, Accept-Ranges'
  );

  const upstreamContentLength = upstream.headers.get('content-length');
  const upstreamContentRange = upstream.headers.get('content-range');

  if (isHead) {
    if (upstream.body) {
      void upstream.body.cancel().catch(() => {});
    }
    if (upstreamContentRange) {
      const slashIdx = upstreamContentRange.lastIndexOf('/');
      const total = slashIdx >= 0 ? upstreamContentRange.slice(slashIdx + 1).trim() : '';
      if (total && /^\d+$/.test(total)) {
        headers.set('Content-Length', total);
      }
    } else if (upstreamContentLength) {
      headers.set('Content-Length', upstreamContentLength);
    }
    return new Response(null, { status: 200, headers });
  }

  // Handle strict TV players (e.g. LG webOS / Safari) that send Range: bytes=0-1 or bytes=0-
  // and require 206 Partial Content even if upstream returns 200 OK.
  const parsedRange = parseRequestedRange(clientRange);
  if (
    parsedRange &&
    upstream.status === 200 &&
    upstream.body
  ) {
    const totalNum =
      upstreamContentLength && /^\d+$/.test(upstreamContentLength)
        ? Number(upstreamContentLength)
        : null;

    if (
      parsedRange.start === 0 &&
      parsedRange.end === null &&
      totalNum !== null &&
      totalNum > 0
    ) {
      headers.set('Content-Length', String(totalNum));
      headers.set('Content-Range', `bytes 0-${totalNum - 1}/${totalNum}`);
      return new Response(upstream.body, { status: 206, headers });
    }

    if (
      parsedRange.start === 0 &&
      parsedRange.end !== null &&
      parsedRange.end < 2 * 1024 * 1024
    ) {
      const slice = await readUpToBytes(upstream.body, parsedRange.end + 1);
      if (slice.byteLength === 0) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': 'bytes */0' },
        });
      }
      const actualEnd = slice.byteLength - 1;
      const totalLabel = totalNum !== null ? String(totalNum) : '*';
      headers.set('Content-Length', String(slice.byteLength));
      headers.set('Content-Range', `bytes 0-${actualEnd}/${totalLabel}`);
      return new Response(slice.buffer as ArrayBuffer, { status: 206, headers });
    }
  }

  if (upstreamContentLength) {
    headers.set('Content-Length', upstreamContentLength);
  }
  if (upstreamContentRange) {
    headers.set('Content-Range', upstreamContentRange);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  });
}
