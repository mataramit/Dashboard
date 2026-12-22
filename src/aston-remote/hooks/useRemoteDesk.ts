import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BANDWIDTH_PRESETS,
  BandwidthMode,
  ConnectionPhase,
  EncryptedEnvelope,
  FileTransferItem,
  IncomingConnectionPrompt,
  OfficeDeviceEntry,
  RemoteInputEvent,
  RemoteInputLog,
  RemotePointerState,
  SavedBookmarkDevice,
  SessionRole,
  WebRtcTelemetry,
} from '../types/remote';
import {
  arrayBufferToBase64,
  base64ToUint8Array,
  computeSha256Hex,
  decryptBytes,
  decryptJson,
  deriveSharedSessionKey,
  EcdhIdentity,
  encryptBytes,
  encryptJson,
  generateEcdhIdentity,
} from '../utils/crypto';
import { detectDeviceProfile, generatePasscode, normalizeDeskId } from '../utils/format';

const CHUNK_SIZE = 32 * 1024; // 32 KB per encrypted chunk
const SESSION_ID_KEY = 'rakitdesk_tab_desk_id';
const FIXED_PROFILE_KEY = 'rakitdesk_fixed_profile';
const BOOKMARKS_KEY = 'rakitdesk_office_bookmarks';
const AUTO_SHARE_KEY = 'rakitdesk_auto_share_on_open';
const LOCAL_AGENT_WS_URL = 'ws://127.0.0.1:47892';

interface StoredFixedProfile {
  deskId: string;
  deviceName: string;
  autoAccept: boolean;
  listedInDirectory: boolean;
}

function loadFixedProfile(): StoredFixedProfile | null {
  try {
    const raw = localStorage.getItem(FIXED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredFixedProfile;
    if (parsed && typeof parsed.deskId === 'string' && parsed.deskId.length === 9) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function loadAutoSharePref(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_SHARE_KEY);
    if (raw === null) return false;
    return raw === 'true';
  } catch {
    return false;
  }
}

interface IncomingFileBuffer {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  totalChunks: number;
  expectedSha256: string;
  chunks: Uint8Array[];
  receivedChunks: number;
  receivedBytes: number;
}

export interface PeerLookupResult {
  targetDeskId: string;
  online: boolean;
  isHosting: boolean;
  deviceName: string | null;
  osName: string | null;
}

export interface UseRemoteDeskOptions {
  authToken?: string | null;
  isRemoteAuthorized?: boolean;
  isRemoteAdmin?: boolean;
}

export function useRemoteDesk(options: UseRemoteDeskOptions = {}) {
  const {
    authToken = null,
    isRemoteAuthorized = false,
    isRemoteAdmin = false,
  } = options;

  const initialProfile = detectDeviceProfile();
  const savedFixed = loadFixedProfile();

  const supportsScreenShare =
    typeof window !== 'undefined' &&
    Boolean(window.isSecureContext) &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';

  const [deskId, setDeskId] = useState<string>(
    () => savedFixed?.deskId || sessionStorage.getItem(SESSION_ID_KEY) || ''
  );
  const [deviceName, setDeviceName] = useState<string>(
    () => savedFixed?.deviceName || initialProfile.deviceName
  );
  const [osName] = useState<string>(initialProfile.osName);
  const [passcode, setPasscode] = useState<string>(() => generatePasscode(6));
  const [autoAccept, setAutoAccept] = useState<boolean>(() => savedFixed?.autoAccept ?? true);
  const [autoShareOnOpen, setAutoShareOnOpenState] = useState<boolean>(() => loadAutoSharePref());
  const [awaitingAutoShareGesture, setAwaitingAutoShareGesture] = useState<boolean>(false);
  const [useFixedProfile, setUseFixedProfile] = useState<boolean>(() => Boolean(savedFixed));
  const [listedInDirectory, setListedInDirectory] = useState<boolean>(
    () => savedFixed?.listedInDirectory ?? true
  );
  const [needsFixedReclaim, setNeedsFixedReclaim] = useState<boolean>(false);

  // Local OS Control Agent Bridge status
  const [localAgentConnected, setLocalAgentConnected] = useState<boolean>(false);
  const [localAgentPlatform, setLocalAgentPlatform] = useState<string | null>(null);
  const [remoteHostAgentReady, setRemoteHostAgentReady] = useState<boolean>(false);

  // Admin Fix Password status
  const [adminFixConfigured, setAdminFixConfigured] = useState<boolean>(false);
  const [adminFixUpdatedAt, setAdminFixUpdatedAt] = useState<number | null>(null);
  const [adminFixSaving, setAdminFixSaving] = useState<boolean>(false);

  const [phase, setPhase] = useState<ConnectionPhase>('connecting-ws');
  const [role, setRole] = useState<SessionRole>('idle');
  const [isHosting, setIsHosting] = useState<boolean>(false);
  const [hostHasAudio, setHostHasAudio] = useState<boolean>(false);
  const [remoteHasAudio, setRemoteHasAudio] = useState<boolean>(false);
  const [remoteHostSharing, setRemoteHostSharing] = useState<boolean | null>(null);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [remotePeerName, setRemotePeerName] = useState<string>('');
  const [remotePeerDeskId, setRemotePeerDeskId] = useState<string>('');
  const [safetyFingerprint, setSafetyFingerprint] = useState<string>('');
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);

  const [incomingPrompt, setIncomingPrompt] = useState<IncomingConnectionPrompt | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [screenCaptureNeedsTopTab, setScreenCaptureNeedsTopTab] = useState<boolean>(false);

  const [isInputLocked, setIsInputLocked] = useState<boolean>(false);
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(false);
  const [audioVolume, setAudioVolume] = useState<number>(0.85);
  const [bandwidthMode, setBandwidthMode] = useState<BandwidthMode>('hd');
  const [isRemoteControlActive, setIsRemoteControlActive] = useState<boolean>(true);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const [fileTransfers, setFileTransfers] = useState<FileTransferItem[]>([]);
  const [remotePointer, setRemotePointer] = useState<RemotePointerState>({
    xRatio: 0.5,
    yRatio: 0.5,
    visible: false,
    updatedAt: 0,
  });
  const [inputLogs, setInputLogs] = useState<RemoteInputLog[]>([]);
  const [peerLookup, setPeerLookup] = useState<PeerLookupResult | null>(null);
  const [directoryDevices, setDirectoryDevices] = useState<OfficeDeviceEntry[]>([]);
  const [bookmarks, setBookmarks] = useState<SavedBookmarkDevice[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      return raw ? (JSON.parse(raw) as SavedBookmarkDevice[]) : [];
    } catch {
      return [];
    }
  });

  const [telemetry, setTelemetry] = useState<WebRtcTelemetry>({
    bitrateKbps: 0,
    fps: 0,
    width: 0,
    height: 0,
    rttMs: null,
    bytesReceivedOrSent: 0,
    transportMode: 'connecting',
  });

  // Mutable refs for WebSocket, WebRTC, Local OS Agent, and Crypto
  const wsRef = useRef<WebSocket | null>(null);
  const agentWsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const ecdhRef = useRef<EcdhIdentity | null>(null);
  const aesKeyRef = useRef<CryptoKey | null>(null);
  const iceCandidatesQueueRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingSignalsRef = useRef<
    Array<{ sessionId: string; signalType: string; data: unknown }>
  >([]);
  const signalChainRef = useRef<Promise<void>>(Promise.resolve());
  const needsRenegotiationRef = useRef<boolean>(false);
  const incomingFilesRef = useRef<Map<string, IncomingFileBuffer>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeSessionRef = useRef<string | null>(null);
  const roleRef = useRef<SessionRole>('idle');
  const isHostingRef = useRef<boolean>(false);
  const bandwidthModeRef = useRef<BandwidthMode>('hd');
  const sessionStartRef = useRef<number | null>(null);
  const prevStatsRef = useRef<{ timestamp: number; bytes: number } | null>(null);
  const authTokenRef = useRef<string | null>(authToken);
  const isRemoteAuthorizedRef = useRef<boolean>(isRemoteAuthorized);
  const attemptedAutoShareRef = useRef<boolean>(false);
  const autoAcceptRef = useRef<boolean>(autoAccept);
  const deviceNameRef = useRef<string>(deviceName);
  const passcodeRef = useRef<string>(passcode);
  const localAgentConnectedRef = useRef<boolean>(false);
  const localAgentPlatformRef = useRef<string | null>(null);

  useEffect(() => {
    activeSessionRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    roleRef.current = role;
  }, [role]);

  useEffect(() => {
    isHostingRef.current = isHosting;
  }, [isHosting]);

  useEffect(() => {
    bandwidthModeRef.current = bandwidthMode;
  }, [bandwidthMode]);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    isRemoteAuthorizedRef.current = isRemoteAuthorized;
    if (!isRemoteAuthorized) {
      setDirectoryDevices([]);
      setPeerLookup(null);
    }
  }, [isRemoteAuthorized]);

  const refreshAdminFixStatus = useCallback(async () => {
    if (!isRemoteAdmin) {
      setAdminFixConfigured(false);
      setAdminFixUpdatedAt(null);
      return;
    }
    try {
      const headers: Record<string, string> = {};
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch('/api/remote/admin-password/status', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        configured?: boolean;
        updatedAt?: number | null;
      };
      setAdminFixConfigured(Boolean(data.configured));
      setAdminFixUpdatedAt(typeof data.updatedAt === 'number' ? data.updatedAt : null);
    } catch {
      // Ignore transient status fetch error
    }
  }, [isRemoteAdmin]);

  useEffect(() => {
    void refreshAdminFixStatus();
  }, [refreshAdminFixStatus, authToken]);

  const saveAdminFixPassword = useCallback(
    async (rawFixPassword: string): Promise<boolean> => {
      const trimmed = rawFixPassword.trim();
      if (trimmed.length < 4 || trimmed.length > 32) {
        setErrorNotice('Fix Password Admin harus 4–32 karakter.');
        return false;
      }
      setErrorNotice(null);
      setAdminFixSaving(true);
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await fetch('/api/remote/admin-password', {
          method: 'PUT',
          credentials: 'include',
          headers,
          body: JSON.stringify({ fixPassword: trimmed }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          configured?: boolean;
          updatedAt?: number | null;
          error?: string;
        };
        if (!res.ok) {
          setErrorNotice(data.error || 'Gagal menyimpan Fix Password Admin.');
          return false;
        }
        setAdminFixConfigured(Boolean(data.configured));
        setAdminFixUpdatedAt(typeof data.updatedAt === 'number' ? data.updatedAt : Date.now());
        setStatusNotice('Fix Password Admin berhasil disimpan.');
        return true;
      } catch {
        setErrorNotice('Gagal menghubungi server untuk menyimpan Fix Password Admin.');
        return false;
      } finally {
        setAdminFixSaving(false);
      }
    },
    []
  );

  const clearAdminFixPassword = useCallback(async (): Promise<boolean> => {
    setErrorNotice(null);
    setAdminFixSaving(true);
    try {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch('/api/remote/admin-password', {
        method: 'DELETE',
        credentials: 'include',
        headers,
      });
      const data = (await res.json().catch(() => ({}))) as {
        configured?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setErrorNotice(data.error || 'Gagal menghapus Fix Password Admin.');
        return false;
      }
      setAdminFixConfigured(Boolean(data.configured));
      setAdminFixUpdatedAt(null);
      setStatusNotice('Fix Password Admin dihapus.');
      return true;
    } catch {
      setErrorNotice('Gagal menghubungi server.');
      return false;
    } finally {
      setAdminFixSaving(false);
    }
  }, []);

  useEffect(() => {
    autoAcceptRef.current = autoAccept;
  }, [autoAccept]);

  useEffect(() => {
    deviceNameRef.current = deviceName;
  }, [deviceName]);

  useEffect(() => {
    passcodeRef.current = passcode;
  }, [passcode]);

  const sendToLocalAgent = useCallback((payload: Record<string, unknown>) => {
    const ws = agentWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
      } catch {
        // Ignore transient write error
      }
    }
  }, []);

  const syncHostScreenHintToAgent = useCallback(() => {
    const videoTrack = localStreamRef.current?.getVideoTracks()[0];
    if (!videoTrack || !localAgentConnectedRef.current) return;
    const settings = videoTrack.getSettings();
    if (settings.width && settings.height) {
      sendToLocalAgent({
        type: 'screen-hint',
        width: settings.width,
        height: settings.height,
      });
    }
  }, [sendToLocalAgent]);

  const setAutoShareOnOpen = useCallback((enabled: boolean) => {
    setAutoShareOnOpenState(enabled);
    if (!enabled) {
      setAwaitingAutoShareGesture(false);
    }
    try {
      localStorage.setItem(AUTO_SHARE_KEY, String(enabled));
    } catch {
      // Ignore storage error
    }
  }, []);

  const appendInputLog = useCallback((kind: RemoteInputLog['kind'], detail: string) => {
    setInputLogs((prev) => [
      { id: crypto.randomUUID(), kind, detail, timestamp: Date.now() },
      ...prev.slice(0, 39),
    ]);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const applyBandwidthPresetToHost = useCallback(async (mode: BandwidthMode) => {
    const preset = BANDWIDTH_PRESETS[mode];
    const pc = pcRef.current;
    if (pc) {
      const senders = pc.getSenders();
      for (const sender of senders) {
        if (sender.track?.kind === 'video') {
          try {
            const params = sender.getParameters();
            if (!params.encodings || params.encodings.length === 0) {
              params.encodings = [{}];
            }
            params.encodings[0].maxBitrate = preset.maxBitrateBps;
            params.encodings[0].maxFramerate = preset.maxFramerate;
            params.encodings[0].scaleResolutionDownBy = preset.scaleDownBy;
            params.degradationPreference =
              mode === 'data-saver' ? 'maintain-framerate' : 'balanced';
            await sender.setParameters(params);
          } catch {
            // Some browsers restrict encoding fields
          }
        }
      }
    }

    const stream = localStreamRef.current;
    if (stream) {
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        try {
          await videoTrack.applyConstraints({
            frameRate: { ideal: preset.maxFramerate, max: preset.maxFramerate },
          });
        } catch {
          // Ignore unsupported track constraints
        }
      }
    }
  }, []);

  const cleanupPeerConnection = useCallback((keepHostingStream: boolean) => {
    if (dcRef.current) {
      try {
        dcRef.current.close();
      } catch {
        // ignore
      }
      dcRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore
      }
      pcRef.current = null;
    }

    aesKeyRef.current = null;
    ecdhRef.current = null;
    iceCandidatesQueueRef.current = [];
    pendingSignalsRef.current = [];
    needsRenegotiationRef.current = false;
    prevStatsRef.current = null;
    incomingFilesRef.current.clear();

    setRemoteStream(null);
    setActiveSessionId(null);
    setRemotePeerName('');
    setRemotePeerDeskId('');
    setSafetyFingerprint('');
    setSessionStartedAt(null);
    setIsInputLocked(false);
    setRemoteHasAudio(false);
    setRemoteHostSharing(null);
    setRemoteHostAgentReady(false);
    setRemotePointer((p) => ({ ...p, visible: false }));
    setTelemetry({
      bitrateKbps: 0,
      fps: 0,
      width: 0,
      height: 0,
      rttMs: null,
      bytesReceivedOrSent: 0,
      transportMode: 'connecting',
    });

    if (!keepHostingStream) {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
        localStreamRef.current = null;
      }
      setLocalStream(null);
      setIsHosting(false);
      isHostingRef.current = false;
      setHostHasAudio(false);
      setRole('idle');
      roleRef.current = 'idle';
      setPhase(wsRef.current?.readyState === WebSocket.OPEN ? 'ready' : 'disconnected');
    } else {
      setRole(isHostingRef.current ? 'host' : 'idle');
      setPhase('ready');
    }
  }, []);

  const sendEncryptedEnvelope = useCallback(
    async (kind: EncryptedEnvelope['kind'], payload: unknown) => {
      const key = aesKeyRef.current;
      const sessionId = activeSessionRef.current;
      if (!key || !sessionId) return;

      const { ivB64, cipherB64 } = await encryptJson(key, payload);
      const envelope: EncryptedEnvelope = { kind, ivB64, cipherB64 };
      const serialized = JSON.stringify(envelope);

      if (dcRef.current && dcRef.current.readyState === 'open') {
        dcRef.current.send(serialized);
      } else {
        sendWs({
          type: 'relay-packet',
          sessionId,
          payload: envelope,
        });
      }
    },
    [sendWs]
  );

  // Keep host browser renderer unthrottled when minimized (prevents Chrome/Edge Efficiency Mode
  // and background tab freezing from pausing WebRTC DataChannel & local OS agent forwarding).
  useEffect(() => {
    const isHostActive = isHosting || role === 'host';
    if (!isHostActive || typeof window === 'undefined') return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let osc: OscillatorNode | null = null;
    try {
      ctx = new AudioCtx();
      osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 20;
      gain.gain.value = 0.00001; // Effectively silent, keeps Chromium media thread awake
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    } catch {
      ctx = null;
      osc = null;
    }

    const resumeAudioIfNeeded = () => {
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', resumeAudioIfNeeded, { passive: true });
    window.addEventListener('keydown', resumeAudioIfNeeded, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', resumeAudioIfNeeded);
      window.removeEventListener('keydown', resumeAudioIfNeeded);
      try {
        osc?.stop();
      } catch {
        // ignore
      }
      try {
        void ctx?.close();
      } catch {
        // ignore
      }
    };
  }, [isHosting, role]);

  // Connect silently to Local OS Remote Control Agent (127.0.0.1:47892) only while hosting
  // so idle or viewer tabs never steal the agent's local socket from the active host tab.
  useEffect(() => {
    const shouldConnectAgent = isHosting || role === 'host';
    if (!shouldConnectAgent || typeof window === 'undefined' || !('WebSocket' in window)) {
      if (agentWsRef.current) {
        try {
          agentWsRef.current.close();
        } catch {
          // ignore
        }
        agentWsRef.current = null;
      }
      localAgentConnectedRef.current = false;
      localAgentPlatformRef.current = null;
      setLocalAgentConnected(false);
      setLocalAgentPlatform(null);
      return;
    }

    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let agentPingTimer: ReturnType<typeof setInterval> | null = null;

    const connectLocalAgent = () => {
      if (disposed) return;
      try {
        const ws = new WebSocket(LOCAL_AGENT_WS_URL);
        agentWsRef.current = ws;

        ws.onopen = () => {
          if (agentPingTimer) clearInterval(agentPingTimer);
          agentPingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try {
                ws.send(JSON.stringify({ type: 'ping' }));
              } catch {
                // ignore
              }
            }
          }, 10000);
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string) as {
              type?: string;
              platform?: string;
            };
            if (msg.type === 'agent-ready') {
              localAgentConnectedRef.current = true;
              localAgentPlatformRef.current = msg.platform ?? 'desktop';
              setLocalAgentConnected(true);
              setLocalAgentPlatform(msg.platform ?? 'desktop');
              syncHostScreenHintToAgent();
              if (roleRef.current === 'host' && activeSessionRef.current) {
                void sendEncryptedEnvelope('control', {
                  action: 'host-agent-state',
                  connected: true,
                  platform: msg.platform ?? 'desktop',
                });
              }
            }
          } catch {
            // ignore
          }
        };

        ws.onclose = () => {
          if (agentPingTimer) {
            clearInterval(agentPingTimer);
            agentPingTimer = null;
          }
          if (agentWsRef.current === ws) {
            agentWsRef.current = null;
          }
          const wasConnected = localAgentConnectedRef.current;
          localAgentConnectedRef.current = false;
          localAgentPlatformRef.current = null;
          if (!disposed) {
            setLocalAgentConnected(false);
            setLocalAgentPlatform(null);
            if (wasConnected && roleRef.current === 'host' && activeSessionRef.current) {
              void sendEncryptedEnvelope('control', {
                action: 'host-agent-state',
                connected: false,
              });
            }
            reconnectTimer = setTimeout(connectLocalAgent, 3000);
          }
        };

        ws.onerror = () => {
          // Silent retry when local agent is not running yet
        };
      } catch {
        if (!disposed) {
          reconnectTimer = setTimeout(connectLocalAgent, 3000);
        }
      }
    };

    connectLocalAgent();

    return () => {
      disposed = true;
      if (agentPingTimer) clearInterval(agentPingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        agentWsRef.current?.close();
      } catch {
        // ignore
      }
      agentWsRef.current = null;
    };
  }, [isHosting, role, sendEncryptedEnvelope, syncHostScreenHintToAgent]);

  const handleEncryptedEnvelope = useCallback(
    async (envelope: EncryptedEnvelope) => {
      const key = aesKeyRef.current;
      if (!key) return;

      try {
        if (envelope.kind === 'control') {
          const cmd = await decryptJson<{
            action: string;
            locked?: boolean;
            mode?: BandwidthMode;
            hasAudio?: boolean;
            sharing?: boolean;
            connected?: boolean;
          }>(key, envelope.ivB64, envelope.cipherB64);

          if (cmd.action === 'set-input-lock' && typeof cmd.locked === 'boolean') {
            setIsInputLocked(cmd.locked);
            appendInputLog(
              'lock',
              cmd.locked
                ? 'Input lokal dikunci oleh pengendali jarak jauh'
                : 'Kunci input lokal dibuka kembali'
            );
          } else if (cmd.action === 'set-bandwidth-mode' && cmd.mode) {
            setBandwidthMode(cmd.mode);
            if (roleRef.current === 'host') {
              await applyBandwidthPresetToHost(cmd.mode);
            }
          } else if (cmd.action === 'host-audio-state' && typeof cmd.hasAudio === 'boolean') {
            setRemoteHasAudio(cmd.hasAudio);
          } else if (cmd.action === 'host-screen-state' && typeof cmd.sharing === 'boolean') {
            setRemoteHostSharing(cmd.sharing);
          } else if (cmd.action === 'host-agent-state' && typeof cmd.connected === 'boolean') {
            setRemoteHostAgentReady(cmd.connected);
          }
          return;
        }

        if (envelope.kind === 'input') {
          const evt = await decryptJson<RemoteInputEvent>(
            key,
            envelope.ivB64,
            envelope.cipherB64
          );

          // Execute real OS-level mouse/keyboard control if Host Agent is active
          if (roleRef.current === 'host' && localAgentConnectedRef.current) {
            sendToLocalAgent(evt as unknown as Record<string, unknown>);
          }

          if (typeof evt.xRatio === 'number' && typeof evt.yRatio === 'number') {
            setRemotePointer({
              xRatio: evt.xRatio,
              yRatio: evt.yRatio,
              visible: true,
              lastAction:
                evt.type === 'click' || evt.type === 'dblclick'
                  ? 'Klik'
                  : evt.type === 'scroll'
                    ? 'Gulir'
                    : undefined,
              updatedAt: Date.now(),
            });
          }
          if (evt.type === 'click' || evt.type === 'dblclick') {
            appendInputLog(
              'click',
              `${evt.type === 'dblclick' ? 'Klik ganda' : `Klik ${evt.button === 2 ? 'kanan' : 'kiri'}`} (${Math.round((evt.xRatio ?? 0) * 100)}%, ${Math.round((evt.yRatio ?? 0) * 100)}%)`
            );
          } else if (evt.type === 'text' && evt.text) {
            appendInputLog('keyboard', `Teks: "${evt.text.slice(0, 24)}"`);
          } else if (evt.type === 'keydown' && evt.key) {
            appendInputLog('keyboard', `Tombol: ${evt.key}`);
          } else if (evt.type === 'shortcut' && Array.isArray(evt.keys)) {
            appendInputLog('keyboard', `Pintasan: ${evt.keys.join('+')}`);
          } else if (evt.type === 'scroll') {
            appendInputLog('scroll', `Gulir (${Math.round(evt.deltaY ?? 0)}px)`);
          }
          return;
        }

        if (envelope.kind === 'clipboard') {
          const data = await decryptJson<{ text: string }>(key, envelope.ivB64, envelope.cipherB64);
          if (data.text) {
            if (roleRef.current === 'host' && localAgentConnectedRef.current) {
              sendToLocalAgent({ type: 'clipboard', text: data.text });
            }
            try {
              await navigator.clipboard.writeText(data.text);
              setStatusNotice('Teks clipboard diterima & disalin secara terenkripsi.');
            } catch {
              setStatusNotice(`Clipboard diterima: "${data.text.slice(0, 60)}"`);
            }
          }
          return;
        }

        if (envelope.kind === 'file-meta') {
          const meta = await decryptJson<{
            id: string;
            name: string;
            size: number;
            mimeType: string;
            totalChunks: number;
            sha256: string;
          }>(key, envelope.ivB64, envelope.cipherB64);

          incomingFilesRef.current.set(meta.id, {
            id: meta.id,
            name: meta.name,
            size: meta.size,
            mimeType: meta.mimeType || 'application/octet-stream',
            totalChunks: meta.totalChunks,
            expectedSha256: meta.sha256,
            chunks: new Array(meta.totalChunks),
            receivedChunks: 0,
            receivedBytes: 0,
          });

          setFileTransfers((prev) => [
            {
              id: meta.id,
              name: meta.name,
              size: meta.size,
              mimeType: meta.mimeType || 'application/octet-stream',
              direction: 'incoming',
              receivedBytes: 0,
              progress: 0,
              status: 'transferring',
              timestamp: Date.now(),
            },
            ...prev,
          ]);
          return;
        }

        if (envelope.kind === 'file-chunk') {
          const chunkMsg = await decryptJson<{
            id: string;
            index: number;
            dataB64: string;
          }>(key, envelope.ivB64, envelope.cipherB64);

          const buf = incomingFilesRef.current.get(chunkMsg.id);
          if (!buf) return;

          const chunkBytes = base64ToUint8Array(chunkMsg.dataB64);
          if (!buf.chunks[chunkMsg.index]) {
            buf.chunks[chunkMsg.index] = chunkBytes;
            buf.receivedChunks += 1;
            buf.receivedBytes += chunkBytes.byteLength;
          }

          const progress = Math.min(
            99,
            Math.round((buf.receivedChunks / Math.max(1, buf.totalChunks)) * 100)
          );
          setFileTransfers((prev) =>
            prev.map((item) =>
              item.id === buf.id
                ? { ...item, receivedBytes: buf.receivedBytes, progress, status: 'transferring' }
                : item
            )
          );
          return;
        }

        if (envelope.kind === 'file-complete') {
          const done = await decryptJson<{ id: string }>(key, envelope.ivB64, envelope.cipherB64);
          const buf = incomingFilesRef.current.get(done.id);
          if (!buf) return;

          setFileTransfers((prev) =>
            prev.map((item) =>
              item.id === buf.id ? { ...item, status: 'verifying', progress: 99 } : item
            )
          );

          const combined = new Uint8Array(buf.size);
          let offset = 0;
          for (let i = 0; i < buf.totalChunks; i++) {
            const c = buf.chunks[i];
            if (!c) {
              throw new Error('Potongan file tidak lengkap.');
            }
            combined.set(c, offset);
            offset += c.byteLength;
          }

          const actualHash = await computeSha256Hex(combined);
          if (actualHash !== buf.expectedSha256) {
            setFileTransfers((prev) =>
              prev.map((item) =>
                item.id === buf.id
                  ? {
                      ...item,
                      status: 'error',
                      errorMessage: 'Verifikasi integritas SHA-256 gagal.',
                    }
                  : item
              )
            );
            incomingFilesRef.current.delete(buf.id);
            return;
          }

          const blob = new Blob([combined], { type: buf.mimeType });
          const downloadUrl = URL.createObjectURL(blob);

          setFileTransfers((prev) =>
            prev.map((item) =>
              item.id === buf.id
                ? {
                    ...item,
                    receivedBytes: buf.size,
                    progress: 100,
                    status: 'completed',
                    sha256: actualHash,
                    downloadUrl,
                  }
                : item
            )
          );
          incomingFilesRef.current.delete(buf.id);
        }
      } catch (err) {
        console.error('Encrypted envelope processing error:', err);
      }
    },
    [appendInputLog, applyBandwidthPresetToHost, sendToLocalAgent]
  );

  const wireDataChannel = useCallback(
    (dc: RTCDataChannel) => {
      dcRef.current = dc;
      dc.onopen = () => {
        setTelemetry((t) => ({ ...t, transportMode: 'p2p-datachannel' }));
        if (roleRef.current === 'host') {
          void sendEncryptedEnvelope('control', {
            action: 'host-audio-state',
            hasAudio: Boolean(localStreamRef.current?.getAudioTracks().length),
          });
          void sendEncryptedEnvelope('control', {
            action: 'host-screen-state',
            sharing: Boolean(localStreamRef.current?.getVideoTracks().length),
          });
          void sendEncryptedEnvelope('control', {
            action: 'host-agent-state',
            connected: localAgentConnectedRef.current,
            platform: localAgentPlatformRef.current ?? 'desktop',
          });
          void sendEncryptedEnvelope('control', {
            action: 'set-bandwidth-mode',
            mode: bandwidthModeRef.current,
          });
        }
      };
      dc.onclose = () => {
        setTelemetry((t) => ({ ...t, transportMode: 'encrypted-relay' }));
      };
      dc.onmessage = (event) => {
        try {
          const envelope = JSON.parse(event.data as string) as EncryptedEnvelope;
          void handleEncryptedEnvelope(envelope);
        } catch {
          // ignore malformed packet
        }
      };
    },
    [handleEncryptedEnvelope, sendEncryptedEnvelope]
  );

  const renegotiateHostOffer = useCallback(
    async (pc: RTCPeerConnection, sessionId: string) => {
      if (pc.signalingState !== 'stable') {
        needsRenegotiationRef.current = true;
        return;
      }
      needsRenegotiationRef.current = false;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendWs({
        type: 'rtc-signal',
        sessionId,
        signalType: 'offer',
        data: offer,
      });
    },
    [sendWs]
  );

  const attachLocalStreamToPeer = useCallback(
    async (stream: MediaStream) => {
      const pc = pcRef.current;
      const sessionId = activeSessionRef.current;
      if (!pc || !sessionId || roleRef.current !== 'host') return;

      const senders = pc.getSenders();
      let changed = false;

      for (const track of stream.getTracks()) {
        const sameTrackSender = senders.find((s) => s.track?.id === track.id);
        if (sameTrackSender) continue;

        const reusableSender = senders.find(
          (s) => s.track === null && s.dtmf === null && track.kind === 'video'
        );
        const sameKindSender = senders.find((s) => s.track?.kind === track.kind);

        if (sameKindSender) {
          await sameKindSender.replaceTrack(track);
        } else if (reusableSender) {
          await reusableSender.replaceTrack(track);
        } else {
          pc.addTrack(track, stream);
          changed = true;
        }
      }

      await applyBandwidthPresetToHost(bandwidthModeRef.current);

      void sendEncryptedEnvelope('control', {
        action: 'host-audio-state',
        hasAudio: stream.getAudioTracks().length > 0,
      });
      void sendEncryptedEnvelope('control', {
        action: 'host-screen-state',
        sharing: stream.getVideoTracks().length > 0,
      });

      if (changed || !pc.remoteDescription) {
        await renegotiateHostOffer(pc, sessionId);
      }
    },
    [applyBandwidthPresetToHost, renegotiateHostOffer, sendEncryptedEnvelope]
  );

  const processRtcSignal = useCallback(
    (sessionId: string, signalType: string, data: unknown) => {
      const pc = pcRef.current;
      if (!pc || activeSessionRef.current !== sessionId) {
        if (activeSessionRef.current === sessionId) {
          pendingSignalsRef.current.push({ sessionId, signalType, data });
        }
        return;
      }

      signalChainRef.current = signalChainRef.current
        .then(async () => {
          const activePc = pcRef.current;
          if (!activePc || activeSessionRef.current !== sessionId) return;

          if (signalType === 'offer') {
            await activePc.setRemoteDescription(
              new RTCSessionDescription(data as RTCSessionDescriptionInit)
            );
            for (const cand of iceCandidatesQueueRef.current) {
              try {
                await activePc.addIceCandidate(new RTCIceCandidate(cand));
              } catch {
                // ignore stale candidate
              }
            }
            iceCandidatesQueueRef.current = [];
            const answer = await activePc.createAnswer();
            await activePc.setLocalDescription(answer);
            sendWs({
              type: 'rtc-signal',
              sessionId,
              signalType: 'answer',
              data: answer,
            });
          } else if (signalType === 'answer') {
            if (activePc.signalingState === 'have-local-offer') {
              await activePc.setRemoteDescription(
                new RTCSessionDescription(data as RTCSessionDescriptionInit)
              );
              for (const cand of iceCandidatesQueueRef.current) {
                try {
                  await activePc.addIceCandidate(new RTCIceCandidate(cand));
                } catch {
                  // ignore stale candidate
                }
              }
              iceCandidatesQueueRef.current = [];
            }
          } else if (signalType === 'ice-candidate' && data) {
            const candidateInit = data as RTCIceCandidateInit;
            if (activePc.remoteDescription) {
              try {
                await activePc.addIceCandidate(new RTCIceCandidate(candidateInit));
              } catch {
                // ignore stale candidate
              }
            } else {
              iceCandidatesQueueRef.current.push(candidateInit);
            }
          }
        })
        .catch(() => {
          // keep signal chain healthy on transient negotiation errors
        });
    },
    [sendWs]
  );

  const createPeerConnection = useCallback(
    async (sessionId: string, isHostSide: boolean) => {
      let iceServers: RTCIceServer[] = [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ];
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);
        const res = await fetch('/api/ice-config', { signal: controller.signal });
        clearTimeout(timeoutId);
        if (res.ok) {
          const data = (await res.json()) as { iceServers?: RTCIceServer[] };
          if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            iceServers = data.iceServers;
          }
        }
      } catch {
        // fallback to default STUN
      }

      if (activeSessionRef.current !== sessionId) return null;

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'rtc-signal',
            sessionId,
            signalType: 'ice-candidate',
            data: event.candidate.toJSON(),
          });
        }
      };

      pc.onsignalingstatechange = () => {
        if (
          isHostSide &&
          needsRenegotiationRef.current &&
          pc.signalingState === 'stable' &&
          activeSessionRef.current === sessionId
        ) {
          void renegotiateHostOffer(pc, sessionId);
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setPhase('connected');
          const now = Date.now();
          setSessionStartedAt((prev) => prev ?? now);
          sessionStartRef.current = sessionStartRef.current ?? now;
          setTelemetry((t) => ({
            ...t,
            transportMode:
              dcRef.current?.readyState === 'open' ? 'p2p-datachannel' : 'encrypted-relay',
          }));
          if (isHostSide) {
            syncHostScreenHintToAgent();
            void sendEncryptedEnvelope('control', {
              action: 'host-audio-state',
              hasAudio: Boolean(localStreamRef.current?.getAudioTracks().length),
            });
            void sendEncryptedEnvelope('control', {
              action: 'host-screen-state',
              sharing: Boolean(localStreamRef.current?.getVideoTracks().length),
            });
            void sendEncryptedEnvelope('control', {
              action: 'host-agent-state',
              connected: localAgentConnectedRef.current,
              platform: localAgentPlatformRef.current ?? 'desktop',
            });
          }
        } else if (pc.connectionState === 'failed') {
          if (activeSessionRef.current === sessionId) {
            setErrorNotice(
              'Koneksi layar WebRTC gagal (firewall/NAT berbeda jaringan). Coba hubungkan di jaringan Wi-Fi/LAN yang sama atau konfigurasi server TURN.'
            );
            cleanupPeerConnection(isHostSide && isHostingRef.current);
          }
        } else if (pc.connectionState === 'closed') {
          if (activeSessionRef.current === sessionId) {
            cleanupPeerConnection(isHostSide && isHostingRef.current);
          }
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' && activeSessionRef.current === sessionId) {
          setErrorNotice(
            'Jalur jaringan layar (ICE) terhambat firewall/NAT. Pastikan kedua PC berada di jaringan yang saling terhubung atau aktifkan TURN server.'
          );
        }
      };

      if (isHostSide) {
        const dc = pc.createDataChannel('rakitdesk-e2e', { ordered: true });
        wireDataChannel(dc);

        const stream = localStreamRef.current;
        if (stream) {
          stream.getTracks().forEach((track) => {
            pc.addTrack(track, stream);
          });
          await applyBandwidthPresetToHost(bandwidthModeRef.current);
        }

        await renegotiateHostOffer(pc, sessionId);
      } else {
        pc.ondatachannel = (event) => {
          wireDataChannel(event.channel);
        };
        pc.ontrack = (event) => {
          const [incomingStream] = event.streams;
          if (incomingStream) {
            setRemoteStream(incomingStream);
            setRemoteHasAudio(incomingStream.getAudioTracks().length > 0);
            if (event.track.kind === 'video') {
              setRemoteHostSharing(true);
            }
          } else {
            setRemoteStream((prev) => {
              const nextStream = prev ? new MediaStream(prev.getTracks()) : new MediaStream();
              if (!nextStream.getTracks().some((t) => t.id === event.track.id)) {
                nextStream.addTrack(event.track);
              }
              setRemoteHasAudio(nextStream.getAudioTracks().length > 0);
              return nextStream;
            });
            if (event.track.kind === 'video') {
              setRemoteHostSharing(true);
            }
          }
        };
      }

      // Flush any RTC offers/ICE candidates that arrived before pcRef.current was ready
      const queued = pendingSignalsRef.current.filter((item) => item.sessionId === sessionId);
      pendingSignalsRef.current = pendingSignalsRef.current.filter(
        (item) => item.sessionId !== sessionId
      );
      for (const item of queued) {
        processRtcSignal(item.sessionId, item.signalType, item.data);
      }

      return pc;
    },
    [
      applyBandwidthPresetToHost,
      cleanupPeerConnection,
      processRtcSignal,
      renegotiateHostOffer,
      sendEncryptedEnvelope,
      sendWs,
      syncHostScreenHintToAgent,
      wireDataChannel,
    ]
  );

  const acceptIncomingSession = useCallback(
    async (prompt: IncomingConnectionPrompt) => {
      setIncomingPrompt(null);
      setErrorNotice(null);
      activeSessionRef.current = prompt.sessionId;
      setActiveSessionId(prompt.sessionId);
      setRemotePeerDeskId(prompt.viewerDeskId);
      setRemotePeerName(prompt.viewerName);
      setRole('host');
      roleRef.current = 'host';
      setPhase('handshaking');

      if (!localStreamRef.current) {
        setStatusNotice(
          'Sesi diterima. Klik "Bagikan Layar Sekarang" agar layar PC ini tampil di perangkat pengendali.'
        );
      }

      const identity = await generateEcdhIdentity();
      ecdhRef.current = identity;

      if (prompt.viewerPublicKeyJwk) {
        const derived = await deriveSharedSessionKey(
          identity.keyPair.privateKey,
          identity.publicKeyJwk,
          prompt.viewerPublicKeyJwk
        );
        aesKeyRef.current = derived.aesKey;
        setSafetyFingerprint(derived.safetyFingerprint);
      }

      sendWs({
        type: 'connect-response',
        sessionId: prompt.sessionId,
        accepted: true,
        publicKeyJwk: identity.publicKeyJwk,
      });

      await createPeerConnection(prompt.sessionId, true);
    },
    [createPeerConnection, sendWs]
  );

  const rejectIncomingSession = useCallback(
    (prompt: IncomingConnectionPrompt) => {
      setIncomingPrompt(null);
      sendWs({
        type: 'connect-response',
        sessionId: prompt.sessionId,
        accepted: false,
        reason: 'Permintaan remote ditolak oleh pengguna host.',
      });
    },
    [sendWs]
  );

  // Sync auth token with WebSocket whenever login/permission state updates
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'auth',
          token: authToken ?? '',
        })
      );
      if (isRemoteAuthorized) {
        wsRef.current.send(JSON.stringify({ type: 'list-directory' }));
      }
    }
  }, [authToken, isRemoteAuthorized]);

  // WebSocket signaling lifecycle (auto-connect on app open)
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connectWs = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        const storedFixed = loadFixedProfile();
        if (authTokenRef.current || isRemoteAuthorizedRef.current) {
          ws.send(
            JSON.stringify({
              type: 'auth',
              token: authTokenRef.current ?? '',
            })
          );
        }
        ws.send(
          JSON.stringify({
            type: 'register',
            deskId: storedFixed?.deskId || sessionStorage.getItem(SESSION_ID_KEY) || '',
            deviceName: deviceNameRef.current,
            osName,
            passcode: passcodeRef.current,
            autoAccept: autoAcceptRef.current,
            isHosting: isHostingRef.current,
            useFixedProfile: Boolean(storedFixed),
            listedInDirectory: storedFixed ? storedFixed.listedInDirectory : listedInDirectory,
          })
        );
        if (isRemoteAuthorizedRef.current) {
          ws.send(JSON.stringify({ type: 'list-directory' }));
        }
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data as string) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type as string;

        if (type === 'registered') {
          const assigned = String(msg.deskId ?? '');
          setDeskId(assigned);
          sessionStorage.setItem(SESSION_ID_KEY, assigned);
          if (msg.useFixedProfile) {
            setUseFixedProfile(true);
            localStorage.setItem(
              FIXED_PROFILE_KEY,
              JSON.stringify({
                deskId: assigned,
                deviceName: String(msg.deviceName ?? deviceNameRef.current),
                autoAccept: Boolean(msg.autoAccept),
                listedInDirectory: Boolean(msg.listedInDirectory),
              })
            );
          }
          if (!activeSessionRef.current) {
            setPhase('ready');
          }
          return;
        }

        if (type === 'fixed-id-claim-failed') {
          setNeedsFixedReclaim(true);
          setStatusNotice(
            String(
              msg.message ??
                'Masukkan kata sandi tetap perangkat ini lalu klik Simpan Tetap untuk memakai ID lama.'
            )
          );
          return;
        }

        if (type === 'directory-list') {
          if (Array.isArray(msg.devices)) {
            setDirectoryDevices(msg.devices as OfficeDeviceEntry[]);
          }
          return;
        }

        if (type === 'peer-status') {
          setPeerLookup({
            targetDeskId: String(msg.targetDeskId ?? ''),
            online: Boolean(msg.online),
            isHosting: Boolean(msg.isHosting),
            deviceName: (msg.deviceName as string | null) ?? null,
            osName: (msg.osName as string | null) ?? null,
          });
          return;
        }

        if (type === 'connect-pending') {
          setActiveSessionId(String(msg.sessionId ?? ''));
          setRemotePeerDeskId(String(msg.hostDeskId ?? ''));
          setRemotePeerName(String(msg.hostName ?? 'Komputer Tujuan'));
          setPhase('handshaking');
          setStatusNotice('Menunggu persetujuan pemilik perangkat...');
          return;
        }

        if (type === 'incoming-connection') {
          const promptData: IncomingConnectionPrompt = {
            sessionId: String(msg.sessionId ?? ''),
            viewerDeskId: String(msg.viewerDeskId ?? ''),
            viewerName: String(msg.viewerName ?? 'Pengendali Jarak Jauh'),
            viewerOs: String(msg.viewerOs ?? 'Desktop'),
            viewerPublicKeyJwk: (msg.viewerPublicKeyJwk as JsonWebKey | null) ?? null,
          };

          if (msg.autoAccept) {
            await acceptIncomingSession(promptData);
          } else {
            setIncomingPrompt(promptData);
          }
          return;
        }

        if (type === 'connect-accepted') {
          const sessionId = String(msg.sessionId ?? '');
          const hostPubJwk = msg.hostPublicKeyJwk as JsonWebKey | null;
          setStatusNotice(null);
          activeSessionRef.current = sessionId;
          setActiveSessionId(sessionId);
          setRole('viewer');
          roleRef.current = 'viewer';
          setPhase('handshaking');

          if (ecdhRef.current && hostPubJwk) {
            const derived = await deriveSharedSessionKey(
              ecdhRef.current.keyPair.privateKey,
              ecdhRef.current.publicKeyJwk,
              hostPubJwk
            );
            aesKeyRef.current = derived.aesKey;
            setSafetyFingerprint(derived.safetyFingerprint);
          }

          await createPeerConnection(sessionId, false);
          return;
        }

        if (type === 'connect-rejected') {
          setStatusNotice(null);
          setErrorNotice(String(msg.reason ?? 'Koneksi ditolak.'));
          cleanupPeerConnection(isHostingRef.current);
          return;
        }

        if (type === 'rtc-signal') {
          const sessionId = String(msg.sessionId ?? '');
          const signalType = String(msg.signalType ?? '');
          const data = msg.data;
          processRtcSignal(sessionId, signalType, data);
          return;
        }

        if (type === 'relay-packet') {
          const envelope = msg.payload as EncryptedEnvelope;
          if (envelope) {
            await handleEncryptedEnvelope(envelope);
          }
          return;
        }

        if (type === 'session-ended') {
          setIncomingPrompt(null);
          setStatusNotice(String(msg.reason ?? 'Sesi berakhir.'));
          cleanupPeerConnection(isHostingRef.current);
          return;
        }

        if (type === 'error') {
          setErrorNotice(String(msg.message ?? 'Terjadi gangguan pada server sinyal.'));
        }
      };

      ws.onclose = () => {
        if (pingTimer) clearInterval(pingTimer);
        if (!disposed) {
          setPhase('disconnected');
          reconnectTimer = setTimeout(connectWs, 2500);
        }
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (pingTimer) clearInterval(pingTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll real WebRTC stats while connected
  useEffect(() => {
    if (phase !== 'connected' && phase !== 'handshaking') return;

    const timer = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const stats = await pc.getStats();
        let bytesNow = 0;
        let fps = 0;
        let width = 0;
        let height = 0;
        let rttMs: number | null = null;

        stats.forEach((report) => {
          if (
            (roleRef.current === 'viewer' &&
              report.type === 'inbound-rtp' &&
              report.kind === 'video') ||
            (roleRef.current === 'host' &&
              report.type === 'outbound-rtp' &&
              report.kind === 'video')
          ) {
            const bytes =
              roleRef.current === 'viewer'
                ? Number(report.bytesReceived ?? 0)
                : Number(report.bytesSent ?? 0);
            bytesNow += bytes;
            if (typeof report.framesPerSecond === 'number') {
              fps = Math.round(report.framesPerSecond);
            }
            if (typeof report.frameWidth === 'number') width = report.frameWidth;
            if (typeof report.frameHeight === 'number') height = report.frameHeight;
          }

          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            if (typeof report.currentRoundTripTime === 'number') {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          }
        });

        const now = performance.now();
        let bitrateKbps = 0;
        if (prevStatsRef.current && bytesNow >= prevStatsRef.current.bytes) {
          const dtSec = Math.max(0.1, (now - prevStatsRef.current.timestamp) / 1000);
          bitrateKbps = Math.round(((bytesNow - prevStatsRef.current.bytes) * 8) / dtSec / 1000);
        }
        prevStatsRef.current = { timestamp: now, bytes: bytesNow };

        setTelemetry((prev) => ({
          ...prev,
          bitrateKbps,
          fps,
          width,
          height,
          rttMs,
          bytesReceivedOrSent: bytesNow,
          transportMode:
            dcRef.current?.readyState === 'open' ? 'p2p-datachannel' : 'encrypted-relay',
        }));
      } catch {
        // ignore stats error during teardown
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [phase]);

  const startHosting = useCallback(
    async (startOpts?: { silent?: boolean }) => {
      const silent = Boolean(startOpts?.silent);
      if (isHostingRef.current && localStreamRef.current) return;

      if (!silent) {
        setErrorNotice(null);
        setStatusNotice(null);
      }
      setScreenCaptureNeedsTopTab(false);

      if (
        !window.isSecureContext ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getDisplayMedia
      ) {
        if (!silent) {
          setErrorNotice(
            'Berbagi layar hanya tersedia pada browser desktop HTTPS atau localhost (tidak didukung di browser HP).'
          );
        }
        return;
      }

      try {
        const preset = BANDWIDTH_PRESETS[bandwidthModeRef.current];
        type ExtendedDisplayMediaOptions = DisplayMediaStreamOptions & {
          preferCurrentTab?: boolean;
          selfBrowserSurface?: 'include' | 'exclude';
          surfaceSwitching?: 'include' | 'exclude';
          monitorTypeSurfaces?: 'include' | 'exclude';
        };
        const entireScreenConstraints: ExtendedDisplayMediaOptions = {
          video: {
            displaySurface: 'monitor',
            frameRate: { ideal: preset.maxFramerate, max: preset.maxFramerate },
          },
          audio: true,
          preferCurrentTab: false,
          selfBrowserSurface: 'exclude',
          surfaceSwitching: 'exclude',
          monitorTypeSurfaces: 'include',
        };
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getDisplayMedia(entireScreenConstraints);
        } catch (firstErr) {
          if (
            firstErr instanceof Error &&
            (firstErr.name === 'OverconstrainedError' ||
              firstErr.name === 'NotSupportedError' ||
              firstErr.name === 'TypeError')
          ) {
            try {
              stream = await navigator.mediaDevices.getDisplayMedia({
                video: { displaySurface: 'monitor' },
                audio: false,
              });
            } catch (secondErr) {
              if (
                secondErr instanceof Error &&
                (secondErr.name === 'OverconstrainedError' ||
                  secondErr.name === 'NotSupportedError' ||
                  secondErr.name === 'TypeError')
              ) {
                stream = await navigator.mediaDevices.getDisplayMedia({
                  video: true,
                  audio: false,
                });
              } else {
                throw secondErr;
              }
            }
          } else {
            throw firstErr;
          }
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            if (activeSessionRef.current) {
              sendWs({ type: 'end-session', sessionId: activeSessionRef.current });
            }
            sendWs({ type: 'update-host-state', isHosting: false });
            cleanupPeerConnection(false);
          };
        }

        localStreamRef.current = stream;
        setLocalStream(stream);
        setIsHosting(true);
        isHostingRef.current = true;
        setAwaitingAutoShareGesture(false);
        setHostHasAudio(stream.getAudioTracks().length > 0);
        setRole('host');
        roleRef.current = 'host';
        syncHostScreenHintToAgent();

        // If a remote viewer is already connected/handshaking, attach tracks and renegotiate right away
        if (pcRef.current && activeSessionRef.current && roleRef.current === 'host') {
          await attachLocalStreamToPeer(stream);
        }

        sendWs({
          type: 'update-host-state',
          isHosting: true,
          autoAccept: autoAcceptRef.current,
          deviceName: deviceNameRef.current,
          passcode: passcodeRef.current,
        });
        setStatusNotice(
          stream.getAudioTracks().length > 0 ? 'Siaran layar & audio aktif.' : 'Siaran layar aktif.'
        );
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        const errMsg = err instanceof Error ? err.message : '';
        const inIframe = window.self !== window.top;
        const isTransientActivationError =
          /user gesture|transient activation|activation/i.test(errMsg);
        const isPolicyBlock =
          /policy|disallowed|permission/i.test(errMsg) ||
          (inIframe && errName === 'NotAllowedError' && !isTransientActivationError);

        if (isPolicyBlock) {
          setScreenCaptureNeedsTopTab(true);
          setAwaitingAutoShareGesture(false);
          if (!silent) {
            setErrorNotice('Diblokir jendela pratinjau. Buka di tab browser penuh.');
          }
        } else if (errName === 'NotAllowedError' || errName === 'AbortError') {
          if (silent && isTransientActivationError) {
            setAwaitingAutoShareGesture(true);
          } else {
            setAwaitingAutoShareGesture(false);
            if (!silent) {
              setErrorNotice('Izin berbagi layar dibatalkan.');
            }
          }
        } else if (!silent) {
          setErrorNotice(`Gagal berbagi layar${errMsg ? `: ${errMsg}` : '.'}`);
        }
      }
    },
    [attachLocalStreamToPeer, cleanupPeerConnection, sendWs, syncHostScreenHintToAgent]
  );

  // Attempt automatic screen sharing when app becomes ready & online
  useEffect(() => {
    if (
      phase !== 'ready' ||
      !autoShareOnOpen ||
      !supportsScreenShare ||
      isHostingRef.current ||
      attemptedAutoShareRef.current
    ) {
      return;
    }
    attemptedAutoShareRef.current = true;
    void startHosting({ silent: true });
  }, [phase, autoShareOnOpen, supportsScreenShare, startHosting]);

  // If browser blocked initial mount call for missing user gesture, retry once on first pointer/key interaction
  useEffect(() => {
    if (!awaitingAutoShareGesture || !autoShareOnOpen || !supportsScreenShare || isHosting) {
      return;
    }

    let handled = false;
    const handleFirstInteraction = (e: Event) => {
      if (handled || isHostingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.closest('[data-skip-autoshare="true"]') ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      handled = true;
      setAwaitingAutoShareGesture(false);
      void startHosting({ silent: true });
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { capture: true, once: true });
    window.addEventListener('keydown', handleFirstInteraction, { capture: true, once: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction, { capture: true });
      window.removeEventListener('keydown', handleFirstInteraction, { capture: true });
    };
  }, [awaitingAutoShareGesture, autoShareOnOpen, supportsScreenShare, isHosting, startHosting]);

  const stopHosting = useCallback(() => {
    setAwaitingAutoShareGesture(false);
    if (activeSessionRef.current) {
      sendWs({ type: 'end-session', sessionId: activeSessionRef.current });
    }
    sendWs({ type: 'update-host-state', isHosting: false });
    cleanupPeerConnection(false);
  }, [cleanupPeerConnection, sendWs]);

  const connectToRemote = useCallback(
    async (rawTargetId: string, targetPasscode: string) => {
      const cleanId = normalizeDeskId(rawTargetId);
      if (cleanId.length !== 9) {
        setErrorNotice('ID tujuan harus 9 digit.');
        return;
      }
      if (!targetPasscode.trim()) {
        setErrorNotice('Masukkan kata sandi tujuan.');
        return;
      }

      setErrorNotice(null);
      setStatusNotice('Menghubungkan…');
      setPhase('requesting');

      const identity = await generateEcdhIdentity();
      ecdhRef.current = identity;

      sendWs({
        type: 'connect-request',
        targetDeskId: cleanId,
        passcode: targetPasscode.trim(),
        publicKeyJwk: identity.publicKeyJwk,
      });
    },
    [sendWs]
  );

  const disconnectSession = useCallback(() => {
    if (activeSessionRef.current) {
      sendWs({ type: 'end-session', sessionId: activeSessionRef.current });
    }
    cleanupPeerConnection(isHostingRef.current);
  }, [cleanupPeerConnection, sendWs]);

  const checkPeerStatus = useCallback(
    (rawTargetId: string) => {
      if (!isRemoteAuthorizedRef.current) {
        setPeerLookup(null);
        return;
      }
      const cleanId = normalizeDeskId(rawTargetId);
      if (cleanId.length === 9) {
        sendWs({ type: 'lookup-peer', targetDeskId: cleanId });
      } else {
        setPeerLookup(null);
      }
    },
    [sendWs]
  );

  const updateHostSettings = useCallback(
    (updates: {
      passcode?: string;
      autoAccept?: boolean;
      deviceName?: string;
      useFixedProfile?: boolean;
      listedInDirectory?: boolean;
    }) => {
      const nextName = updates.deviceName ?? deviceNameRef.current;
      const nextAuto = updates.autoAccept ?? autoAcceptRef.current;
      const nextFixed = updates.useFixedProfile ?? useFixedProfile;
      const nextListed = updates.listedInDirectory ?? listedInDirectory;

      if (updates.passcode !== undefined) setPasscode(updates.passcode);
      if (updates.autoAccept !== undefined) setAutoAccept(updates.autoAccept);
      if (updates.deviceName !== undefined) setDeviceName(updates.deviceName);
      if (updates.useFixedProfile !== undefined) setUseFixedProfile(updates.useFixedProfile);
      if (updates.listedInDirectory !== undefined) setListedInDirectory(updates.listedInDirectory);

      if (nextFixed && deskId) {
        localStorage.setItem(
          FIXED_PROFILE_KEY,
          JSON.stringify({
            deskId,
            deviceName: nextName,
            autoAccept: nextAuto,
            listedInDirectory: nextListed,
          })
        );
      } else if (updates.useFixedProfile === false) {
        localStorage.removeItem(FIXED_PROFILE_KEY);
      }

      sendWs({
        type: 'update-host-state',
        ...updates,
      });
    },
    [deskId, listedInDirectory, sendWs, useFixedProfile]
  );

  const saveFixedHostProfile = useCallback(
    (fixedPasscode: string, customDeviceName?: string, claimDeskId?: string) => {
      const cleanPass = fixedPasscode.trim();
      if (cleanPass.length < 4 || cleanPass.length > 32) {
        setErrorNotice('Kata sandi tetap harus 4–32 karakter.');
        return;
      }
      const targetId =
        normalizeDeskId(claimDeskId ?? '') || loadFixedProfile()?.deskId || deskId;
      const nextName = (customDeviceName ?? deviceNameRef.current).trim() || deviceNameRef.current;

      setPasscode(cleanPass);
      setDeviceName(nextName);
      setUseFixedProfile(true);
      setNeedsFixedReclaim(false);

      if (targetId && targetId.length === 9) {
        localStorage.setItem(
          FIXED_PROFILE_KEY,
          JSON.stringify({
            deskId: targetId,
            deviceName: nextName,
            autoAccept: autoAcceptRef.current,
            listedInDirectory,
          })
        );
      }

      sendWs({
        type: 'register',
        deskId: targetId,
        deviceName: nextName,
        osName,
        passcode: cleanPass,
        autoAccept: autoAcceptRef.current,
        isHosting: isHostingRef.current,
        useFixedProfile: true,
        listedInDirectory,
      });
      if (isRemoteAuthorizedRef.current) {
        sendWs({ type: 'list-directory' });
      }
      setStatusNotice('ID & kata sandi tetap perangkat berhasil disimpan.');
    },
    [deskId, listedInDirectory, osName, sendWs]
  );

  const refreshDirectory = useCallback(() => {
    if (!isRemoteAuthorizedRef.current) return;
    sendWs({ type: 'list-directory' });
  }, [sendWs]);

  const addBookmark = useCallback((rawId: string, label: string) => {
    const cleanId = normalizeDeskId(rawId);
    if (cleanId.length !== 9) return;
    setBookmarks((prev) => {
      const filtered = prev.filter((b) => b.deskId !== cleanId);
      const next = [
        { deskId: cleanId, label: label.trim() || `PC ${cleanId}`, addedAt: Date.now() },
        ...filtered,
      ];
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const removeBookmark = useCallback((cleanId: string) => {
    setBookmarks((prev) => {
      const next = prev.filter((b) => b.deskId !== cleanId);
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const rotatePasscode = useCallback(() => {
    const next = generatePasscode(6);
    updateHostSettings({ passcode: next });
    return next;
  }, [updateHostSettings]);

  const toggleInputLock = useCallback(async () => {
    const next = !isInputLocked;
    setIsInputLocked(next);
    appendInputLog(
      'lock',
      next ? 'Mengunci input lokal perangkat remote' : 'Membuka kunci input lokal perangkat remote'
    );
    await sendEncryptedEnvelope('control', {
      action: 'set-input-lock',
      locked: next,
    });
  }, [appendInputLog, isInputLocked, sendEncryptedEnvelope]);

  const changeBandwidthMode = useCallback(
    async (mode: BandwidthMode) => {
      setBandwidthMode(mode);
      if (roleRef.current === 'host') {
        await applyBandwidthPresetToHost(mode);
      }
      if (activeSessionRef.current) {
        await sendEncryptedEnvelope('control', {
          action: 'set-bandwidth-mode',
          mode,
        });
      }
    },
    [applyBandwidthPresetToHost, sendEncryptedEnvelope]
  );

  const sendRemoteInputEvent = useCallback(
    async (evt: RemoteInputEvent) => {
      if (!isRemoteControlActive || phase !== 'connected' || roleRef.current !== 'viewer') return;
      await sendEncryptedEnvelope('input', evt);
    },
    [isRemoteControlActive, phase, sendEncryptedEnvelope]
  );

  const sendRemoteShortcut = useCallback(
    async (keys: string[]) => {
      if (phase !== 'connected' || roleRef.current !== 'viewer') return;
      await sendEncryptedEnvelope('input', { type: 'shortcut', keys });
    },
    [phase, sendEncryptedEnvelope]
  );

  const sendEncryptedClipboard = useCallback(
    async (text: string) => {
      if (!text.trim() || !activeSessionRef.current) return;
      await sendEncryptedEnvelope('clipboard', { text });
      setStatusNotice('Teks clipboard dikirim dengan enkripsi AES-256-GCM.');
    },
    [sendEncryptedEnvelope]
  );

  const sendEncryptedFiles = useCallback(
    async (files: FileList | File[]) => {
      const key = aesKeyRef.current;
      const sessionId = activeSessionRef.current;
      if (!key || !sessionId) {
        setErrorNotice('Hubungkan sesi terlebih dahulu sebelum mengirim file terenkripsi.');
        return;
      }

      const list = Array.from(files);
      for (const file of list) {
        const transferId = crypto.randomUUID();
        setFileTransfers((prev) => [
          {
            id: transferId,
            name: file.name,
            size: file.size,
            mimeType: file.type || 'application/octet-stream',
            direction: 'outgoing',
            receivedBytes: 0,
            progress: 0,
            status: 'encrypting',
            timestamp: Date.now(),
          },
          ...prev,
        ]);

        try {
          const buffer = await file.arrayBuffer();
          const sha256 = await computeSha256Hex(buffer);
          const totalChunks = Math.max(1, Math.ceil(buffer.byteLength / CHUNK_SIZE));

          await sendEncryptedEnvelope('file-meta', {
            id: transferId,
            name: file.name,
            size: buffer.byteLength,
            mimeType: file.type || 'application/octet-stream',
            totalChunks,
            sha256,
          });

          const bytes = new Uint8Array(buffer);
          for (let i = 0; i < totalChunks; i++) {
            if (
              dcRef.current &&
              dcRef.current.readyState === 'open' &&
              dcRef.current.bufferedAmount > 512 * 1024
            ) {
              await new Promise((r) => setTimeout(r, 40));
            }

            const slice = bytes.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
            const dataB64 = arrayBufferToBase64(slice);

            await sendEncryptedEnvelope('file-chunk', {
              id: transferId,
              index: i,
              dataB64,
            });

            const sentBytes = Math.min(buffer.byteLength, (i + 1) * CHUNK_SIZE);
            const progress = Math.round(((i + 1) / totalChunks) * 100);
            setFileTransfers((prev) =>
              prev.map((item) =>
                item.id === transferId
                  ? { ...item, receivedBytes: sentBytes, progress, status: 'transferring' }
                  : item
              )
            );
          }

          await sendEncryptedEnvelope('file-complete', { id: transferId });

          const verifySample = await encryptBytes(
            key,
            bytes.subarray(0, Math.min(32, bytes.byteLength))
          );
          await decryptBytes(key, verifySample.ivB64, verifySample.cipherB64);

          setFileTransfers((prev) =>
            prev.map((item) =>
              item.id === transferId
                ? {
                    ...item,
                    receivedBytes: buffer.byteLength,
                    progress: 100,
                    status: 'completed',
                    sha256,
                  }
                : item
            )
          );
        } catch (err) {
          setFileTransfers((prev) =>
            prev.map((item) =>
              item.id === transferId
                ? {
                    ...item,
                    status: 'error',
                    errorMessage: err instanceof Error ? err.message : 'Gagal mengirim file.',
                  }
                : item
            )
          );
        }
      }
    },
    [sendEncryptedEnvelope]
  );

  return {
    deskId,
    deviceName,
    osName,
    passcode,
    autoAccept,
    autoShareOnOpen,
    setAutoShareOnOpen,
    awaitingAutoShareGesture,
    supportsScreenShare,
    localAgentConnected,
    localAgentPlatform,
    remoteHostAgentReady,
    isRemoteAdmin,
    adminFixConfigured,
    adminFixUpdatedAt,
    adminFixSaving,
    refreshAdminFixStatus,
    saveAdminFixPassword,
    clearAdminFixPassword,
    useFixedProfile,
    listedInDirectory,
    needsFixedReclaim,
    phase,
    role,
    isHosting,
    hostHasAudio,
    remoteHasAudio,
    remoteHostSharing,
    activeSessionId,
    remotePeerName,
    remotePeerDeskId,
    safetyFingerprint,
    sessionStartedAt,
    incomingPrompt,
    errorNotice,
    statusNotice,
    screenCaptureNeedsTopTab,
    setErrorNotice,
    setStatusNotice,
    isInputLocked,
    isAudioMuted,
    setIsAudioMuted,
    audioVolume,
    setAudioVolume,
    bandwidthMode,
    isRemoteControlActive,
    setIsRemoteControlActive,
    localStream,
    remoteStream,
    fileTransfers,
    remotePointer,
    inputLogs,
    peerLookup,
    directoryDevices,
    bookmarks,
    telemetry,
    startHosting,
    stopHosting,
    connectToRemote,
    disconnectSession,
    acceptIncomingSession,
    rejectIncomingSession,
    checkPeerStatus,
    updateHostSettings,
    saveFixedHostProfile,
    refreshDirectory,
    addBookmark,
    removeBookmark,
    rotatePasscode,
    toggleInputLock,
    changeBandwidthMode,
    sendRemoteInputEvent,
    sendRemoteShortcut,
    sendEncryptedClipboard,
    sendEncryptedFiles,
  };
}
