import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildCrossPlatformAgentMjs,
  buildWindowsAgentBat,
} from './remoteControlAgentGenerator.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const HOSTS_FILE = path.resolve(DATA_DIR, 'remote-hosts.json');
const ADMIN_CONFIG_FILE = path.resolve(DATA_DIR, 'remote-admin-config.json');

interface AdminRemoteConfig {
  passcodeSalt: string;
  passcodeHashHex: string;
  updatedAt: number;
}

interface PersistedHostRecord {
  deskId: string;
  deviceName: string;
  osName: string;
  passcodeSalt: string;
  passcodeHashHex: string;
  autoAccept: boolean;
  listedInDirectory: boolean;
  updatedAt: number;
}

interface RegisteredPeer {
  deskId: string;
  deviceName: string;
  osName: string;
  passcodeSalt: string;
  passcodeHash: Buffer;
  autoAccept: boolean;
  isHosting: boolean;
  useFixedProfile: boolean;
  listedInDirectory: boolean;
  socket: WebSocket;
  failedAttempts: number;
  lockedUntil: number;
  lastSeen: number;
}

interface ActiveSession {
  sessionId: string;
  hostDeskId: string;
  viewerDeskId: string;
  hostSocket: WebSocket;
  viewerSocket: WebSocket;
  status: 'pending' | 'active';
  createdAt: number;
}

export interface AttachAstonRemoteOptions {
  requireRemoteMiddleware: express.RequestHandler;
  requireRemoteAdminMiddleware: express.RequestHandler;
  checkWsRemoteAuth: (req: http.IncomingMessage, token?: string) => Promise<boolean>;
}

let adminRemoteConfig: AdminRemoteConfig | null = null;
const persistedHosts = new Map<string, PersistedHostRecord>();
const peersByDeskId = new Map<string, RegisteredPeer>();
const deskIdBySocket = new Map<WebSocket, string>();
const sessionsById = new Map<string, ActiveSession>();
const remoteAuthorizedBySocket = new WeakMap<WebSocket, boolean>();

function loadPersistedHosts(): void {
  try {
    if (!fs.existsSync(HOSTS_FILE)) return;
    const raw = fs.readFileSync(HOSTS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PersistedHostRecord[];
    if (Array.isArray(parsed)) {
      for (const rec of parsed) {
        if (rec && typeof rec.deskId === 'string' && rec.deskId.length === 9) {
          persistedHosts.set(rec.deskId, rec);
        }
      }
    }
  } catch {
    // Ignore missing or malformed file on cold start
  }
}

function savePersistedHosts(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const list = Array.from(persistedHosts.values());
    const tmpFile = `${HOSTS_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(list, null, 2), 'utf8');
    fs.renameSync(tmpFile, HOSTS_FILE);
  } catch (err) {
    console.error('Failed to persist remote hosts registry:', err);
  }
}

function loadAdminRemoteConfig(): void {
  try {
    if (!fs.existsSync(ADMIN_CONFIG_FILE)) return;
    const raw = fs.readFileSync(ADMIN_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminRemoteConfig>;
    if (
      parsed &&
      typeof parsed.passcodeSalt === 'string' &&
      typeof parsed.passcodeHashHex === 'string' &&
      parsed.passcodeHashHex.length > 0
    ) {
      adminRemoteConfig = {
        passcodeSalt: parsed.passcodeSalt,
        passcodeHashHex: parsed.passcodeHashHex,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // Ignore missing or malformed config
  }
}

function saveAdminRemoteConfig(next: AdminRemoteConfig | null): void {
  adminRemoteConfig = next;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!next) {
      if (fs.existsSync(ADMIN_CONFIG_FILE)) {
        fs.unlinkSync(ADMIN_CONFIG_FILE);
      }
      return;
    }
    const tmpFile = `${ADMIN_CONFIG_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmpFile, ADMIN_CONFIG_FILE);
  } catch (err) {
    console.error('Failed to persist admin remote config:', err);
  }
}

function verifyAdminFixPasscode(candidate: string): boolean {
  if (!candidate) return false;
  if (adminRemoteConfig) {
    const expected = Buffer.from(adminRemoteConfig.passcodeHashHex, 'hex');
    if (verifyPasscode(candidate, adminRemoteConfig.passcodeSalt, expected)) {
      return true;
    }
  }
  const envPass = (process.env.ADMIN_REMOTE_PASSCODE || '').trim();
  if (envPass && envPass.length >= 4) {
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(envPass, 'utf8');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

function normalizeDeskId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D/g, '').slice(0, 9);
}

function generateUniqueDeskId(): string {
  for (let i = 0; i < 30; i++) {
    const num = crypto.randomInt(100000000, 999999999).toString();
    if (!peersByDeskId.has(num) && !persistedHosts.has(num)) return num;
  }
  return crypto.randomInt(100000000, 999999999).toString();
}

function hashPasscode(passcode: string, salt: string): Buffer {
  return crypto.scryptSync(passcode, salt, 32);
}

function verifyPasscode(passcode: string, salt: string, expectedHash: Buffer): boolean {
  const actual = hashPasscode(passcode, salt);
  if (actual.length !== expectedHash.length) return false;
  return crypto.timingSafeEqual(actual, expectedHash);
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function buildDirectorySnapshot() {
  const entries = new Map<
    string,
    {
      deskId: string;
      deviceName: string;
      osName: string;
      online: boolean;
      isHosting: boolean;
      autoAccept: boolean;
      lastSeen: number;
    }
  >();

  for (const rec of persistedHosts.values()) {
    if (!rec.listedInDirectory) continue;
    entries.set(rec.deskId, {
      deskId: rec.deskId,
      deviceName: rec.deviceName,
      osName: rec.osName,
      online: false,
      isHosting: false,
      autoAccept: rec.autoAccept,
      lastSeen: rec.updatedAt,
    });
  }

  for (const peer of peersByDeskId.values()) {
    if (!peer.listedInDirectory) continue;
    entries.set(peer.deskId, {
      deskId: peer.deskId,
      deviceName: peer.deviceName,
      osName: peer.osName,
      online: true,
      isHosting: peer.isHosting,
      autoAccept: peer.autoAccept,
      lastSeen: peer.lastSeen,
    });
  }

  return Array.from(entries.values()).sort((a, b) => {
    if (a.isHosting !== b.isHosting) return a.isHosting ? -1 : 1;
    if (a.online !== b.online) return a.online ? -1 : 1;
    return a.deviceName.localeCompare(b.deviceName);
  });
}

function broadcastDirectoryToAuthorized(): void {
  const snapshot = buildDirectorySnapshot();
  for (const peer of peersByDeskId.values()) {
    if (remoteAuthorizedBySocket.get(peer.socket)) {
      sendJson(peer.socket, { type: 'directory-list', devices: snapshot });
    }
  }
}

function terminateSession(
  sessionId: string,
  reason: string,
  initiatorSocket?: WebSocket
): void {
  const session = sessionsById.get(sessionId);
  if (!session) return;
  sessionsById.delete(sessionId);

  if (session.hostSocket !== initiatorSocket) {
    sendJson(session.hostSocket, { type: 'session-ended', sessionId, reason });
  }
  if (session.viewerSocket !== initiatorSocket) {
    sendJson(session.viewerSocket, { type: 'session-ended', sessionId, reason });
  }
}

export function attachAstonRemote(
  app: express.Express,
  server: http.Server,
  options: AttachAstonRemoteOptions
) {
  loadPersistedHosts();
  loadAdminRemoteConfig();

  app.get('/api/ice-config', (_req, res) => {
    const iceServers: Array<Record<string, unknown>> = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    if (
      process.env.TURN_URL &&
      process.env.TURN_USERNAME &&
      process.env.TURN_CREDENTIAL
    ) {
      iceServers.push({
        urls: process.env.TURN_URL,
        username: process.env.TURN_USERNAME,
        credential: process.env.TURN_CREDENTIAL,
      });
    }
    res.json({ iceServers });
  });

  app.get('/api/remote-agent/windows', (_req, res) => {
    const script = buildWindowsAgentBat();
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Aston-Remote-Control-Agent.bat"'
    );
    res.send(script);
  });

  app.get('/api/remote-agent/node', (_req, res) => {
    const script = buildCrossPlatformAgentMjs();
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="aston-remote-agent.mjs"'
    );
    res.send(script);
  });

  app.get('/api/directory', options.requireRemoteMiddleware, (_req, res) => {
    res.json({ devices: buildDirectorySnapshot() });
  });

  app.get(
    '/api/remote/admin-password/status',
    options.requireRemoteAdminMiddleware,
    (_req, res) => {
      const envConfigured = Boolean(
        (process.env.ADMIN_REMOTE_PASSCODE || '').trim().length >= 4
      );
      res.json({
        configured: Boolean(adminRemoteConfig) || envConfigured,
        updatedAt: adminRemoteConfig?.updatedAt ?? null,
        viaEnv: envConfigured && !adminRemoteConfig,
      });
    }
  );

  app.put(
    '/api/remote/admin-password',
    options.requireRemoteAdminMiddleware,
    (req, res) => {
      const raw = typeof req.body?.fixPassword === 'string' ? req.body.fixPassword.trim() : '';
      if (raw.length < 4 || raw.length > 32) {
        res.status(400).json({ error: 'Fix Password Admin harus 4–32 karakter.' });
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = hashPasscode(raw, salt);
      const next: AdminRemoteConfig = {
        passcodeSalt: salt,
        passcodeHashHex: hash.toString('hex'),
        updatedAt: Date.now(),
      };
      saveAdminRemoteConfig(next);
      res.json({
        ok: true,
        configured: true,
        updatedAt: next.updatedAt,
      });
    }
  );

  app.delete(
    '/api/remote/admin-password',
    options.requireRemoteAdminMiddleware,
    (_req, res) => {
      saveAdminRemoteConfig(null);
      const envConfigured = Boolean(
        (process.env.ADMIN_REMOTE_PASSCODE || '').trim().length >= 4
      );
      res.json({
        ok: true,
        configured: envConfigured,
        updatedAt: null,
      });
    }
  );

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 2 * 1024 * 1024,
  });

  server.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0];
    if (pathname !== '/ws' && pathname !== '/ws/') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [deskId, peer] of peersByDeskId.entries()) {
      if (
        peer.socket.readyState !== WebSocket.OPEN ||
        now - peer.lastSeen > 90000
      ) {
        peersByDeskId.delete(deskId);
        deskIdBySocket.delete(peer.socket);
        changed = true;
        try {
          peer.socket.terminate();
        } catch {
          // ignore
        }
      } else {
        peer.socket.ping();
      }
    }
    if (changed) {
      broadcastDirectoryToAuthorized();
    }
  }, 30000);

  wss.on('close', () => clearInterval(heartbeatInterval));

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    remoteAuthorizedBySocket.set(ws, false);
    const cookieAuthPromise = options
      .checkWsRemoteAuth(req)
      .then((allowed) => {
        if (allowed) {
          remoteAuthorizedBySocket.set(ws, true);
        }
        return allowed;
      })
      .catch(() => false);

    ws.on('pong', () => {
      const deskId = deskIdBySocket.get(ws);
      if (deskId) {
        const peer = peersByDeskId.get(deskId);
        if (peer) peer.lastSeen = Date.now();
      }
    });

    ws.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString('utf8')) as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'error', message: 'Format pesan sinyal tidak valid.' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'ping') {
        const deskId = deskIdBySocket.get(ws);
        if (deskId) {
          const peer = peersByDeskId.get(deskId);
          if (peer) peer.lastSeen = Date.now();
        }
        sendJson(ws, { type: 'pong' });
        return;
      }

      if (type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token.trim() : '';
        const allowed = token
          ? await options.checkWsRemoteAuth(req, token).catch(() => false)
          : await cookieAuthPromise;
        remoteAuthorizedBySocket.set(ws, Boolean(allowed));
        if (allowed) {
          sendJson(ws, { type: 'directory-list', devices: buildDirectorySnapshot() });
        }
        return;
      }

      if (type === 'register') {
        const requestedId = normalizeDeskId(msg.deskId);
        const deviceName =
          typeof msg.deviceName === 'string' && msg.deviceName.trim()
            ? msg.deviceName.trim().slice(0, 48)
            : 'Komputer Desktop';
        const osName =
          typeof msg.osName === 'string' && msg.osName.trim()
            ? msg.osName.trim().slice(0, 32)
            : 'Web Client';
        const passcode =
          typeof msg.passcode === 'string' ? msg.passcode.trim() : '';
        const autoAccept = Boolean(msg.autoAccept);
        const isHosting = Boolean(msg.isHosting);
        const useFixedProfile = Boolean(msg.useFixedProfile);
        const listedInDirectory = Boolean(msg.listedInDirectory);

        if (passcode.length < 4 || passcode.length > 32) {
          sendJson(ws, {
            type: 'error',
            message: 'Kata sandi sesi harus 4-32 karakter.',
          });
          return;
        }

        const prevDeskId = deskIdBySocket.get(ws);
        if (prevDeskId && prevDeskId !== requestedId) {
          peersByDeskId.delete(prevDeskId);
        }

        let assignedId = requestedId;
        const activeOwner = assignedId ? peersByDeskId.get(assignedId) : undefined;
        const persistedOwner = assignedId
          ? persistedHosts.get(assignedId)
          : undefined;

        if (!assignedId || assignedId.length !== 9) {
          assignedId = generateUniqueDeskId();
        } else if (activeOwner && activeOwner.socket !== ws) {
          assignedId = generateUniqueDeskId();
        } else if (persistedOwner && prevDeskId !== assignedId) {
          const expectedBuf = Buffer.from(persistedOwner.passcodeHashHex, 'hex');
          if (!verifyPasscode(passcode, persistedOwner.passcodeSalt, expectedBuf)) {
            sendJson(ws, {
              type: 'fixed-id-claim-failed',
              message: 'Kata sandi tetap tidak cocok untuk ID ini.',
            });
            assignedId = generateUniqueDeskId();
          }
        }

        const salt = crypto.randomBytes(16).toString('hex');
        const hash = hashPasscode(passcode, salt);
        const peer: RegisteredPeer = {
          deskId: assignedId,
          deviceName,
          osName,
          passcodeSalt: salt,
          passcodeHash: hash,
          autoAccept,
          isHosting,
          useFixedProfile,
          listedInDirectory,
          socket: ws,
          failedAttempts: 0,
          lockedUntil: 0,
          lastSeen: Date.now(),
        };

        peersByDeskId.set(assignedId, peer);
        deskIdBySocket.set(ws, assignedId);

        if (useFixedProfile) {
          persistedHosts.set(assignedId, {
            deskId: assignedId,
            deviceName: peer.deviceName,
            osName: peer.osName,
            passcodeSalt: salt,
            passcodeHashHex: hash.toString('hex'),
            autoAccept: peer.autoAccept,
            listedInDirectory: peer.listedInDirectory,
            updatedAt: Date.now(),
          });
          savePersistedHosts();
        }

        sendJson(ws, {
          type: 'registered',
          deskId: assignedId,
          deviceName: peer.deviceName,
          osName: peer.osName,
          isHosting: peer.isHosting,
          autoAccept: peer.autoAccept,
          useFixedProfile: peer.useFixedProfile,
          listedInDirectory: peer.listedInDirectory,
        });
        broadcastDirectoryToAuthorized();
        return;
      }

      const senderDeskId = deskIdBySocket.get(ws);
      if (!senderDeskId) {
        sendJson(ws, { type: 'error', message: 'Perangkat belum terdaftar.' });
        return;
      }
      const senderPeer = peersByDeskId.get(senderDeskId);
      if (senderPeer) senderPeer.lastSeen = Date.now();

      if (type === 'update-host-state') {
        if (!senderPeer) return;
        if (typeof msg.isHosting === 'boolean') senderPeer.isHosting = msg.isHosting;
        if (typeof msg.autoAccept === 'boolean') senderPeer.autoAccept = msg.autoAccept;
        if (typeof msg.useFixedProfile === 'boolean') {
          senderPeer.useFixedProfile = msg.useFixedProfile;
        }
        if (typeof msg.listedInDirectory === 'boolean') {
          senderPeer.listedInDirectory = msg.listedInDirectory;
        }
        if (typeof msg.deviceName === 'string' && msg.deviceName.trim()) {
          senderPeer.deviceName = msg.deviceName.trim().slice(0, 48);
        }
        if (
          typeof msg.passcode === 'string' &&
          msg.passcode.trim().length >= 4 &&
          msg.passcode.trim().length <= 32
        ) {
          const salt = crypto.randomBytes(16).toString('hex');
          senderPeer.passcodeSalt = salt;
          senderPeer.passcodeHash = hashPasscode(msg.passcode.trim(), salt);
        }
        if (senderPeer.useFixedProfile) {
          persistedHosts.set(senderPeer.deskId, {
            deskId: senderPeer.deskId,
            deviceName: senderPeer.deviceName,
            osName: senderPeer.osName,
            passcodeSalt: senderPeer.passcodeSalt,
            passcodeHashHex: senderPeer.passcodeHash.toString('hex'),
            autoAccept: senderPeer.autoAccept,
            listedInDirectory: senderPeer.listedInDirectory,
            updatedAt: Date.now(),
          });
          savePersistedHosts();
        } else if (persistedHosts.has(senderPeer.deskId)) {
          persistedHosts.delete(senderPeer.deskId);
          savePersistedHosts();
        }
        sendJson(ws, {
          type: 'host-state-updated',
          deskId: senderPeer.deskId,
          isHosting: senderPeer.isHosting,
          autoAccept: senderPeer.autoAccept,
          deviceName: senderPeer.deviceName,
          useFixedProfile: senderPeer.useFixedProfile,
          listedInDirectory: senderPeer.listedInDirectory,
        });
        broadcastDirectoryToAuthorized();
        return;
      }

      if (type === 'list-directory') {
        const isAuthorized =
          remoteAuthorizedBySocket.get(ws) || (await cookieAuthPromise);
        if (!isAuthorized) {
          sendJson(ws, { type: 'directory-list', devices: [] });
          return;
        }
        sendJson(ws, { type: 'directory-list', devices: buildDirectorySnapshot() });
        return;
      }

      if (type === 'lookup-peer') {
        const isAuthorized =
          remoteAuthorizedBySocket.get(ws) || (await cookieAuthPromise);
        if (!isAuthorized) {
          sendJson(ws, {
            type: 'peer-status',
            targetDeskId: '',
            online: false,
            isHosting: false,
            deviceName: null,
            osName: null,
          });
          return;
        }
        const targetId = normalizeDeskId(msg.targetDeskId);
        const target = peersByDeskId.get(targetId);
        const persisted = persistedHosts.get(targetId);
        sendJson(ws, {
          type: 'peer-status',
          targetDeskId: targetId,
          online: Boolean(target),
          isHosting: Boolean(target?.isHosting),
          deviceName: target?.deviceName ?? persisted?.deviceName ?? null,
          osName: target?.osName ?? persisted?.osName ?? null,
        });
        return;
      }

      if (type === 'connect-request') {
        const isAuthorized =
          remoteAuthorizedBySocket.get(ws) || (await cookieAuthPromise);
        if (!isAuthorized) {
          sendJson(ws, {
            type: 'connect-rejected',
            reason: 'Akses remote memerlukan login dengan izin menu Remote.',
          });
          return;
        }
        const targetId = normalizeDeskId(msg.targetDeskId);
        const passcode =
          typeof msg.passcode === 'string' ? msg.passcode.trim() : '';
        if (!targetId || targetId === senderDeskId) {
          sendJson(ws, {
            type: 'connect-rejected',
            reason: 'ID tujuan tidak valid.',
          });
          return;
        }
        const targetPeer = peersByDeskId.get(targetId);
        if (!targetPeer) {
          sendJson(ws, {
            type: 'connect-rejected',
            reason: 'Perangkat tujuan sedang offline.',
          });
          return;
        }
        if (!targetPeer.isHosting) {
          sendJson(ws, {
            type: 'connect-rejected',
            reason: 'Perangkat tujuan belum membagikan layar.',
          });
          return;
        }
        const now = Date.now();
        if (targetPeer.lockedUntil > now) {
          sendJson(ws, {
            type: 'connect-rejected',
            reason: 'Terlalu banyak percobaan gagal.',
          });
          return;
        }
        const matchesHostPass =
          Boolean(passcode) &&
          verifyPasscode(passcode, targetPeer.passcodeSalt, targetPeer.passcodeHash);
        const matchesAdminFix = Boolean(passcode) && verifyAdminFixPasscode(passcode);

        if (!matchesHostPass && !matchesAdminFix) {
          targetPeer.failedAttempts += 1;
          if (targetPeer.failedAttempts >= 5) {
            targetPeer.lockedUntil = now + 30000;
            targetPeer.failedAttempts = 0;
          }
          sendJson(ws, {
            type: 'connect-rejected',
            reason: 'Kata sandi tidak cocok.',
          });
          return;
        }
        targetPeer.failedAttempts = 0;
        const sessionId = crypto.randomUUID();
        sessionsById.set(sessionId, {
          sessionId,
          hostDeskId: targetPeer.deskId,
          viewerDeskId: senderDeskId,
          hostSocket: targetPeer.socket,
          viewerSocket: ws,
          status: 'pending',
          createdAt: now,
        });
        sendJson(ws, {
          type: 'connect-pending',
          sessionId,
          hostDeskId: targetPeer.deskId,
          hostName: targetPeer.deviceName,
          hostOs: targetPeer.osName,
        });
        sendJson(targetPeer.socket, {
          type: 'incoming-connection',
          sessionId,
          viewerDeskId: senderDeskId,
          viewerName: senderPeer?.deviceName ?? 'Pengendali',
          viewerOs: senderPeer?.osName ?? 'Web',
          viewerPublicKeyJwk: msg.publicKeyJwk ?? null,
          autoAccept: targetPeer.autoAccept,
        });
        return;
      }

      if (type === 'connect-response') {
        const sessionId =
          typeof msg.sessionId === 'string' ? msg.sessionId : '';
        const session = sessionsById.get(sessionId);
        if (!session || session.hostSocket !== ws) return;
        if (!msg.accepted) {
          sessionsById.delete(sessionId);
          sendJson(session.viewerSocket, {
            type: 'connect-rejected',
            sessionId,
            reason: 'Koneksi ditolak.',
          });
          return;
        }
        session.status = 'active';
        sendJson(session.viewerSocket, {
          type: 'connect-accepted',
          sessionId,
          hostDeskId: session.hostDeskId,
          hostName: senderPeer?.deviceName ?? 'Host',
          hostOs: senderPeer?.osName ?? 'Desktop',
          hostPublicKeyJwk: msg.publicKeyJwk ?? null,
        });
        return;
      }

      if (type === 'rtc-signal' || type === 'relay-packet') {
        const sessionId =
          typeof msg.sessionId === 'string' ? msg.sessionId : '';
        const session = sessionsById.get(sessionId);
        if (!session || session.status !== 'active') return;
        if (ws !== session.hostSocket && ws !== session.viewerSocket) return;
        const recipient =
          ws === session.hostSocket ? session.viewerSocket : session.hostSocket;
        if (type === 'rtc-signal') {
          sendJson(recipient, {
            type: 'rtc-signal',
            sessionId,
            signalType: msg.signalType,
            data: msg.data,
          });
        } else {
          sendJson(recipient, {
            type: 'relay-packet',
            sessionId,
            payload: msg.payload,
          });
        }
        return;
      }

      if (type === 'end-session') {
        const sessionId =
          typeof msg.sessionId === 'string' ? msg.sessionId : '';
        const session = sessionsById.get(sessionId);
        if (
          !session ||
          (ws !== session.hostSocket && ws !== session.viewerSocket)
        ) {
          return;
        }
        terminateSession(sessionId, 'Sesi diakhiri.', ws);
      }
    });

    ws.on('close', () => {
      const deskId = deskIdBySocket.get(ws);
      let removed = false;
      if (deskId) {
        const peer = peersByDeskId.get(deskId);
        if (peer && peer.socket === ws) {
          peersByDeskId.delete(deskId);
          removed = true;
        }
        deskIdBySocket.delete(ws);
      }
      for (const [sessionId, session] of sessionsById.entries()) {
        if (session.hostSocket === ws || session.viewerSocket === ws) {
          terminateSession(sessionId, 'Koneksi terputus.', ws);
        }
      }
      if (removed) {
        broadcastDirectoryToAuthorized();
      }
    });
  });
}
