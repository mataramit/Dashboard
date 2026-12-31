import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import QRCode from 'qrcode';
import qrcodeTerminal from 'qrcode-terminal';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.join(__dirname, 'auth_info');
const HOST = (process.env.WA_BOT_HOST || '127.0.0.1').trim();
const PORT = Math.max(1024, Math.min(65535, Number(process.env.WA_BOT_PORT) || 3010));
const SECRET = (process.env.WA_BOT_SECRET || '').trim();
const MAX_BODY_BYTES = 64 * 1024;

let sock = null;
let isConnected = false;
let connectedPhone = '';
let latestQrDataUrl = '';
let lastStatusMessage = 'Menyiapkan koneksi WhatsApp...';
let activeWaVersion = '';
let lastErrorDetail = '';
let reconnecting = false;
let manualClosing = false;
let reconnectTimer = null;

function getInstalledBaileysVersion() {
  try {
    const pkgPath = path.join(
      __dirname,
      'node_modules',
      '@whiskeysockets',
      'baileys',
      'package.json'
    );
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return typeof pkg.version === 'string' ? pkg.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

const BAILEYS_VERSION = getInstalledBaileysVersion();

function isLoopbackRemote(req) {
  const addr = String(req.socket?.remoteAddress || '').trim();
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function normalizeWaDigits(raw) {
  let digits = String(raw || '').replace(/\D/g, '').slice(0, 20);
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return digits.slice(0, 18);
}

function escapeHtml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function verifySecret(req) {
  if (!SECRET) return true;
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : authHeader;
  const expected = Buffer.from(SECRET, 'utf8');
  const actual = Buffer.from(bearer, 'utf8');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        reject(new Error('Ukuran permintaan terlalu besar.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8') || '{}';
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    req.on('error', reject);
  });
}

function clearAuthDirectory() {
  try {
    if (fs.existsSync(AUTH_DIR)) {
      fs.rmSync(AUTH_DIR, { recursive: true, force: true });
    }
    fs.mkdirSync(AUTH_DIR, { recursive: true });
  } catch (err) {
    console.error('[WA-BOT] Gagal membersihkan auth_info:', err);
    throw err;
  }
}

async function resolveWaWebVersion() {
  if (typeof fetchLatestWaWebVersion === 'function') {
    try {
      const waLatest = await fetchLatestWaWebVersion({});
      if (Array.isArray(waLatest?.version) && waLatest.version.length === 3) {
        return waLatest.version;
      }
    } catch (err) {
      console.warn(
        '[WA-BOT] fetchLatestWaWebVersion dilewati:',
        err instanceof Error ? err.message : String(err)
      );
    }
  }
  try {
    const latest = await fetchLatestBaileysVersion();
    if (Array.isArray(latest?.version) && latest.version.length === 3) {
      return latest.version;
    }
  } catch (err) {
    console.warn(
      '[WA-BOT] fetchLatestBaileysVersion dilewati:',
      err instanceof Error ? err.message : String(err)
    );
  }
  return undefined;
}

function scheduleReconnect(delayMs) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    reconnecting = false;
    void startWhatsAppSocket();
  }, delayMs);
}

function renderQrPage() {
  const statusColor = isConnected ? '#34d399' : '#E7C675';
  const qrBlock = isConnected
    ? `<div style="margin:18px 0;padding:14px;border-radius:12px;background:#064e3b;border:1px solid #10b981;color:#d1fae5;font-size:13px;">
         WhatsApp Bot sudah terhubung${connectedPhone ? ` dengan nomor <strong>+${escapeHtml(connectedPhone)}</strong>` : ''}.<br/>
         Siap menerima pengiriman otomatis di <code>http://${escapeHtml(HOST)}:${PORT}/send</code>
       </div>`
    : latestQrDataUrl
      ? `<div style="margin:18px auto;padding:14px;background:#ffffff;border-radius:14px;width:fit-content;">
           <img src="${escapeHtml(latestQrDataUrl)}" alt="QR WhatsApp" width="260" height="260" style="display:block;" />
         </div>
         <p style="font-size:12px;color:#cbd5e1;line-height:1.6;">
           Buka WhatsApp di HP operasional hotel → <strong>Perangkat Tertaut</strong> → <strong>Tautkan Perangkat</strong> → scan QR di atas.
         </p>`
      : `<div style="margin:18px 0;padding:16px;border-radius:12px;background:#132B52;border:1px solid #254578;color:#cbd5e1;font-size:13px;">
           QR Code sedang dibuat. Halaman akan refresh otomatis dalam beberapa detik...
         </div>`;

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  ${isConnected ? '' : '<meta http-equiv="refresh" content="5" />'}
  <title>WhatsApp Bot — Aston Inn Mataram</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#071122;font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;">
  <div style="width:100%;max-width:440px;background:#0E2242;border:1px solid #254578;border-radius:18px;padding:26px;text-align:center;">
    <div style="font-size:11px;font-weight:700;letter-spacing:1.2px;color:#E7C675;text-transform:uppercase;">Aston Inn Mataram</div>
    <h1 style="font-size:20px;font-weight:700;margin:8px 0 6px;color:${statusColor};">
      ${isConnected ? 'WhatsApp Bot Terhubung' : 'Scan QR WhatsApp Bot'}
    </h1>
    <p style="font-size:12px;color:#94a3b8;margin:0;">${escapeHtml(lastStatusMessage)}</p>
    ${qrBlock}
    <p style="font-size:11px;color:#64748b;margin-top:14px;">
      Baileys v${escapeHtml(BAILEYS_VERSION)}${activeWaVersion ? ` · WA Web v${escapeHtml(activeWaVersion)}` : ''}<br/>
      Endpoint Webhook: <code style="color:#E7C675;">http://${escapeHtml(HOST)}:${PORT}/send</code>
    </p>
  </div>
</body>
</html>`;
}

async function startWhatsAppSocket() {
  if (reconnecting) return;
  reconnecting = true;
  manualClosing = false;
  try {
    fs.mkdirSync(AUTH_DIR, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
    const version = await resolveWaWebVersion();
    activeWaVersion = Array.isArray(version) ? version.join('.') : '';

    const nextSock = makeWASocket({
      ...(version ? { version } : {}),
      auth: state,
      logger: pino({ level: 'error' }),
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      generateHighQualityLinkPreview: false,
      markOnlineOnConnect: false,
      getMessage: async () => undefined,
    });

    sock = nextSock;
    nextSock.ev.on('creds.update', saveCreds);

    nextSock.ev.on('connection.update', async (update) => {
      if (nextSock !== sock) return;
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        isConnected = false;
        lastErrorDetail = '';
        lastStatusMessage = 'Silakan scan QR code untuk menautkan WhatsApp operasional hotel.';
        console.log(
          '\n[WA-BOT] Scan QR code ini (atau buka http://%s:%d/qr di browser):',
          HOST,
          PORT
        );
        qrcodeTerminal.generate(qr, { small: true });
        try {
          latestQrDataUrl = await QRCode.toDataURL(qr, { width: 280, margin: 1 });
        } catch {
          latestQrDataUrl = '';
        }
      }

      if (connection === 'open') {
        isConnected = true;
        latestQrDataUrl = '';
        lastErrorDetail = '';
        const rawJid = nextSock.user?.id || '';
        connectedPhone = rawJid.split(':')[0].split('@')[0] || '';
        lastStatusMessage = 'Tersambung dan siap mengirim pesan WhatsApp otomatis.';
        console.log(
          `[WA-BOT] TERHUBUNG! Nomor: ${connectedPhone ? '+' + connectedPhone : 'Aktif'} | Baileys v${BAILEYS_VERSION} | WA Web v${activeWaVersion || 'default'} | Webhook: http://${HOST}:${PORT}/send`
        );
      }

      if (connection === 'close') {
        isConnected = false;
        if (manualClosing) {
          reconnecting = false;
          return;
        }
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const closeMsg = lastDisconnect?.error?.message || '';
        if (closeMsg) {
          lastErrorDetail = `Disconnect ${statusCode ?? '-'}: ${closeMsg}`;
        }
        const isLoggedOut = statusCode === DisconnectReason.loggedOut;
        if (isLoggedOut) {
          connectedPhone = '';
          latestQrDataUrl = '';
          lastStatusMessage =
            'Sesi WhatsApp logout. Klik Reset Sesi & Scan QR Ulang di menu IT → WhatsApp (atau hapus wa-bot/auth_info lalu jalankan ulang).';
          console.log(`[WA-BOT] ${lastStatusMessage}`);
          reconnecting = false;
          return;
        }
        lastStatusMessage = `Koneksi terputus (${statusCode ?? '-'}), mencoba menghubungkan ulang...`;
        console.log(`[WA-BOT] ${lastStatusMessage}`);
        scheduleReconnect(4000);
        return;
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    lastErrorDetail = msg;
    lastStatusMessage = `Gagal memuat WhatsApp: ${msg}`;
    console.error('[WA-BOT]', lastStatusMessage);
    scheduleReconnect(6000);
    return;
  }
  reconnecting = false;
}

async function resetAuthAndRestart() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  manualClosing = true;
  isConnected = false;
  connectedPhone = '';
  latestQrDataUrl = '';
  lastErrorDetail = '';
  lastStatusMessage = 'Mereset sesi WhatsApp dan menyiapkan QR baru...';

  const wasConnected = isConnected;
  const prevSock = sock;
  sock = null;
  if (prevSock) {
    if (wasConnected) {
      try {
        await Promise.race([
          prevSock.logout(),
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]);
      } catch {
        // Ignore logout failure when session is already invalid/stale
      }
    }
    try {
      if (typeof prevSock.destroy === 'function') {
        prevSock.destroy();
      } else if (typeof prevSock.end === 'function') {
        prevSock.end(undefined);
      }
    } catch {
      // Ignore socket close failure
    }
  }

  clearAuthDirectory();
  reconnecting = false;
  manualClosing = false;
  await startWhatsAppSocket();
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'GET' && reqUrl.pathname === '/health') {
    sendJson(res, 200, {
      ok: true,
      connected: isConnected,
      phone: connectedPhone || null,
      qrPending: Boolean(latestQrDataUrl),
      message: lastStatusMessage,
      baileysVersion: BAILEYS_VERSION,
      waVersion: activeWaVersion || null,
      nodeVersion: process.versions.node,
      lastError: lastErrorDetail || null,
    });
    return;
  }

  if (req.method === 'GET' && (reqUrl.pathname === '/' || reqUrl.pathname === '/qr')) {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(renderQrPage());
    return;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/reset-auth') {
    if (!isLoopbackRemote(req) || !verifySecret(req)) {
      sendJson(res, 403, { ok: false, error: 'Akses reset sesi WA ditolak.' });
      return;
    }
    try {
      await resetAuthAndRestart();
      sendJson(res, 200, {
        ok: true,
        message: 'Sesi WhatsApp berhasil direset. Buka halaman QR untuk scan ulang.',
      });
    } catch (err) {
      sendJson(res, 500, {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal mereset sesi WhatsApp.',
      });
    }
    return;
  }

  if (req.method === 'POST' && reqUrl.pathname === '/send') {
    if (!verifySecret(req)) {
      sendJson(res, 401, { ok: false, error: 'Token WA_BOT_SECRET tidak cocok.' });
      return;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message || 'Payload tidak valid.' });
      return;
    }
    const digits = normalizeWaDigits(body?.phone || body?.target || '');
    const message = String(body?.message || '').trim();
    if (digits.length < 8 || digits.length > 16) {
      sendJson(res, 400, { ok: false, error: 'Nomor WhatsApp tujuan tidak valid.' });
      return;
    }
    if (!message) {
      sendJson(res, 400, { ok: false, error: 'Pesan WhatsApp tidak boleh kosong.' });
      return;
    }
    if (!sock || !isConnected) {
      sendJson(res, 503, {
        ok: false,
        error: `WhatsApp Bot belum terhubung. Buka http://${HOST}:${PORT}/qr untuk scan QR terlebih dahulu.`,
      });
      return;
    }
    const safeText = message.slice(0, 4000);
    const defaultJid = `${digits}@s.whatsapp.net`;
    let targetJid = defaultJid;

    try {
      // Resolve canonical WhatsApp JID so newer accounts route cleanly
      try {
        const checks = await sock.onWhatsApp(digits);
        const match = Array.isArray(checks)
          ? checks.find((c) => c && c.exists && typeof c.jid === 'string')
          : null;
        if (Array.isArray(checks) && checks.length > 0 && !match) {
          sendJson(res, 400, {
            ok: false,
            error: `Nomor +${digits} tidak terdaftar di WhatsApp.`,
          });
          return;
        }
        if (match?.jid) {
          targetJid = match.jid;
        }
      } catch (lookupErr) {
        console.warn(
          `[WA-BOT] onWhatsApp(+${digits}) dilewati:`,
          lookupErr instanceof Error ? lookupErr.message : String(lookupErr)
        );
      }

      try {
        await sock.sendMessage(targetJid, { text: safeText });
      } catch (firstErr) {
        const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        const statusCode = firstErr?.output?.statusCode;
        console.error(
          `[WA-BOT] Percobaan 1 gagal ke ${targetJid} (baileys=${BAILEYS_VERSION}, wa=${activeWaVersion || 'default'}, status=${statusCode ?? '-'}):`,
          firstMsg,
          firstErr?.data ?? ''
        );
        if (targetJid !== defaultJid) {
          await sock.sendMessage(defaultJid, { text: safeText });
          targetJid = defaultJid;
        } else if (statusCode === 400 || firstMsg.toLowerCase().includes('bad-request')) {
          await new Promise((r) => setTimeout(r, 800));
          await sock.sendMessage(defaultJid, { text: safeText });
        } else {
          throw firstErr;
        }
      }

      lastErrorDetail = '';
      console.log(`[WA-BOT] Pesan terkirim ke ${targetJid} (+${digits})`);
      sendJson(res, 200, { ok: true, to: digits, jid: targetJid });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Gagal mengirim pesan WhatsApp.';
      const statusCode = err?.output?.statusCode;
      const errData =
        err?.data !== undefined
          ? typeof err.data === 'string'
            ? err.data
            : JSON.stringify(err.data).slice(0, 200)
          : '';
      const diag = `Baileys v${BAILEYS_VERSION} · WA ${activeWaVersion || 'default'} · status=${statusCode ?? '-'}${errData ? ` · ${errData}` : ''}`;
      lastErrorDetail = `${rawMsg} (${diag})`;
      console.error(
        `[WA-BOT] Gagal kirim ke +${digits} (jid=${targetJid}, ${diag}):`,
        rawMsg
      );
      const isBadRequest =
        rawMsg.toLowerCase().includes('bad-request') || statusCode === 400;
      const isOldBaileys = BAILEYS_VERSION.startsWith('6.');
      const friendly = isBadRequest
        ? isOldBaileys
          ? `WhatsApp menolak pengiriman (bad-request) karena paket wa-bot masih versi lama (${diag}). Jalankan update-server.bat untuk upgrade ke Baileys v7.3.1.`
          : `WhatsApp menolak pengiriman (bad-request) [${diag}]. Klik "Reset Sesi & Scan QR Ulang" di menu IT → WhatsApp lalu scan QR kembali.`
        : `${rawMsg} [${diag}]`;
      sendJson(res, 500, { ok: false, error: friendly });
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: 'Endpoint tidak ditemukan.' });
});

server.listen(PORT, HOST, () => {
  console.log('====================================================');
  console.log('  ASTON INN MATARAM — BOT WA LOKAL GRATIS (BAILEYS)');
  console.log(`  Baileys    : v${BAILEYS_VERSION} | Node v${process.versions.node}`);
  console.log(`  Halaman QR : http://${HOST}:${PORT}/qr`);
  console.log(`  Webhook    : http://${HOST}:${PORT}/send`);
  console.log(`  Cek Status : http://${HOST}:${PORT}/health`);
  console.log(`  Secret     : ${SECRET ? 'Aktif (WA_BOT_SECRET)' : 'Nonaktif (lokal 127.0.0.1 saja)'}`);
  console.log('====================================================');
  void startWhatsAppSocket();
});
