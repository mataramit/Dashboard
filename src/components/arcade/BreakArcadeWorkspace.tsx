import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Gamepad2,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  LogOut,
  MapPin,
  Play,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import {
  buildArcadeWsUrl,
  createArcadeRoomApi,
  fetchArcadeConfigApi,
  fetchArcadeLeaderboard,
  fetchArcadeOnlineUsersApi,
  fetchArcadeRoomApi,
  fetchArcadeState,
  joinArcadeRoomApi,
  leaveArcadeRoomApi,
  rotateArcadePackApi,
  saveArcadeConfigApi,
  sendArcadeInvitesApi,
  startArcadeRoomApi,
  submitArcadeGeoCheckApi,
  toggleArcadeOptInApi,
  type ArcadeAccessDto,
  type ArcadeGameType,
  type ArcadeGeoFenceConfigDto,
  type ArcadeGeoStatusDto,
  type ArcadeInviteStatus,
  type ArcadeLeaderboardDto,
  type ArcadeLobbyRoomDto,
  type ArcadeMealWindowDto,
  type ArcadeOnlineUserDto,
  type ArcadeRoomDto,
  type ArcadeRoomInviteDto,
} from '../../services/arcadeClient';
import { GuessPictureGameView } from './GuessPictureGameView';
import { TriviaGameView } from './TriviaGameView';
import { UnoGameView } from './UnoGameView';
import { ArcadePttBar, type ArcadePttSignalEvent } from './ArcadePttBar';
import { playArcadeSound } from './arcadeSound';
import { useAppLocale } from '../../i18n/LocaleContext';

interface BreakArcadeWorkspaceProps {
  isAdmin?: boolean;
  initialRoom?: ArcadeRoomDto | null;
  onInitialRoomConsumed?: () => void;
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

function gameMeta(game: ArcadeGameType): {
  label: string;
  desc: string;
  minLabel: string;
  icon: typeof Layers;
  accent: string;
} {
  switch (game) {
    case 'uno':
      return {
        label: 'UNO',
        desc: '2–4 pemain, highlight kartu valid & tooltip pemula',
        minLabel: '2–4 pemain',
        icon: Layers,
        accent: 'border-rose-400/40 bg-rose-500/10 text-rose-200',
      };
    case 'trivia':
      return {
        label: 'Trivia',
        desc: '10 soal, timer server, bonus kecepatan',
        minLabel: 'Min. 2 pemain',
        icon: HelpCircle,
        accent: 'border-sky-400/40 bg-sky-500/10 text-sky-200',
      };
    case 'guess':
      return {
        label: 'Tebak Gambar',
        desc: 'Gambar internal anti-broken, tebak tercepat menang',
        minLabel: 'Min. 2 pemain',
        icon: ImageIcon,
        accent: 'border-amber-400/40 bg-amber-500/10 text-amber-200',
      };
  }
}

export const BreakArcadeWorkspace: React.FC<BreakArcadeWorkspaceProps> = ({
  isAdmin = false,
  initialRoom = null,
  onInitialRoomConsumed,
}) => {
  const { t } = useAppLocale();
  const [loading, setLoading] = useState(true);
  const [muted, setMuted] = useState(true); // Default muted per spec
  const [access, setAccess] = useState<ArcadeAccessDto | null>(null);
  const [me, setMe] = useState<{ userId: string; name: string; department: string } | null>(
    null
  );
  const [lobbyRooms, setLobbyRooms] = useState<ArcadeLobbyRoomDto[]>([]);
  const [activeRoom, setActiveRoom] = useState<ArcadeRoomDto | null>(null);
  const [leaderboard, setLeaderboard] = useState<ArcadeLeaderboardDto | null>(null);
  const [boardTab, setBoardTab] = useState<'top10' | 'champions'>('top10');
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Online employees & room invites
  const [onlineUsers, setOnlineUsers] = useState<ArcadeOnlineUserDto[]>([]);
  const [outgoingInvites, setOutgoingInvites] = useState<ArcadeRoomInviteDto[]>([]);
  const [selectedInviteIds, setSelectedInviteIds] = useState<string[]>([]);
  const [invitingUserId, setInvitingUserId] = useState<string | null>(null);

  // Supporting geo-tagging (radius 20m — never hard-blocks alone)
  const [geoStatus, setGeoStatus] = useState<ArcadeGeoStatusDto | null>(null);
  const [geoChecking, setGeoChecking] = useState(false);
  const [pttIncoming, setPttIncoming] = useState<ArcadePttSignalEvent | null>(null);

  // Admin settings modal
  const [configOpen, setConfigOpen] = useState(false);
  const [allowlistText, setAllowlistText] = useState('');
  const [windowsDraft, setWindowsDraft] = useState<ArcadeMealWindowDto[]>([]);
  const [geoFenceDraft, setGeoFenceDraft] = useState<ArcadeGeoFenceConfigDto>({
    enabled: true,
    hotelLat: -8.5892,
    hotelLng: 116.1225,
    radiusMeters: 20,
  });
  const [savingConfig, setSavingConfig] = useState(false);
  const [rotatingPack, setRotatingPack] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomCodeRef = useRef<string | undefined>(undefined);
  activeRoomCodeRef.current = activeRoom?.code;

  const sendWsMessage = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const data = await fetchArcadeState();
      setAccess(data.access);
      setMe(data.me);
      setLobbyRooms(data.lobbyRooms);
      setActiveRoom(data.activeRoom);
      setLeaderboard(data.leaderboard);
      if (data.myGeoStatus !== undefined) setGeoStatus(data.myGeoStatus ?? null);
      if (data.config?.geoFence) setGeoFenceDraft(data.config.geoFence);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Gagal memuat Break Arcade.', 'Failed to load Break Arcade.'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const refreshLeaderboardOnly = useCallback(async () => {
    try {
      const lb = await fetchArcadeLeaderboard();
      setLeaderboard(lb);
    } catch {
      // Non-fatal
    }
  }, []);

  const refreshOnlineUsers = useCallback(async () => {
    try {
      const data = await fetchArcadeOnlineUsersApi(activeRoomCodeRef.current);
      setOnlineUsers(data.users);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  useEffect(() => {
    if (initialRoom) {
      setActiveRoom(initialRoom);
      onInitialRoomConsumed?.();
    }
  }, [initialRoom, onInitialRoomConsumed]);

  useEffect(() => {
    if (!access?.allowed) return;
    void refreshOnlineUsers();
    const timer = window.setInterval(() => {
      void refreshOnlineUsers();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [access?.allowed, activeRoom?.code, refreshOnlineUsers]);

  // Real-time WebSocket connection with automatic reconnection + ping
  useEffect(() => {
    let closedByUnmount = false;
    let reconnectTimer: number | undefined;
    let pingTimer: number | undefined;

    const connect = () => {
      if (closedByUnmount) return;
      try {
        const ws = new WebSocket(buildArcadeWsUrl(activeRoomCodeRef.current));
        wsRef.current = ws;

        ws.onopen = () => {
          if (activeRoomCodeRef.current) {
            ws.send(
              JSON.stringify({
                type: 'subscribe',
                roomCode: activeRoomCodeRef.current,
              })
            );
          }
          pingTimer = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 5000);
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data || '{}')) as {
              type?: string;
              room?: ArcadeRoomDto | null;
              lobbyRooms?: ArcadeLobbyRoomDto[];
            };
            if (Array.isArray(msg.lobbyRooms)) {
              setLobbyRooms(msg.lobbyRooms);
            }
            if (msg.type === 'arcade:update' && msg.room !== undefined) {
              if (msg.room) {
                setActiveRoom((prev) => {
                  if (prev?.status === 'playing' && msg.room?.status === 'finished') {
                    void refreshLeaderboardOnly();
                  }
                  return msg.room ?? null;
                });
              }
            } else if (msg.type === 'arcade:invite') {
              window.dispatchEvent(new CustomEvent('aston:arcade-invite', { detail: msg }));
            } else if (msg.type === 'arcade:invite_status') {
              const evtData = msg as unknown as {
                roomCode?: string;
                outgoing?: ArcadeRoomInviteDto[];
              };
              if (
                Array.isArray(evtData.outgoing) &&
                (!evtData.roomCode || evtData.roomCode === activeRoomCodeRef.current)
              ) {
                setOutgoingInvites(evtData.outgoing);
                void refreshOnlineUsers();
              }
            } else if (msg.type === 'ptt:speaking' || msg.type === 'ptt:signal') {
              setPttIncoming(msg as unknown as ArcadePttSignalEvent);
            }
          } catch {
            // Ignore malformed WS message
          }
        };

        ws.onclose = () => {
          if (pingTimer) window.clearInterval(pingTimer);
          if (!closedByUnmount) {
            reconnectTimer = window.setTimeout(connect, 2500);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        if (!closedByUnmount) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      }
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      wsRef.current?.close();
    };
  }, [refreshLeaderboardOnly]);

  // Keep WS subscription synced when activeRoom changes
  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'subscribe',
          roomCode: activeRoom?.code || undefined,
        })
      );
    }
  }, [activeRoom?.code]);

  // Lightweight fallback sync when playing (checks IP drift too)
  useEffect(() => {
    if (!activeRoom || activeRoom.status !== 'playing') return;
    const id = window.setInterval(() => {
      void fetchArcadeRoomApi(activeRoom.code)
        .then((updated) => {
          setActiveRoom(updated);
          if (updated.status === 'finished') {
            void refreshLeaderboardOnly();
          }
        })
        .catch(() => {});
    }, 8000);
    return () => window.clearInterval(id);
  }, [activeRoom, refreshLeaderboardOnly]);

  const handleCreateRoom = async (game: ArcadeGameType) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { room, invites } = await createArcadeRoomApi(
        game,
        selectedInviteIds.length > 0 ? selectedInviteIds : undefined
      );
      setActiveRoom(room);
      setSelectedInviteIds([]);
      if (invites && invites.length > 0) {
        setOutgoingInvites(invites);
        setNotice(
          t(
            `Room ${room.code} dibuat & ${invites.length} undangan terkirim.`,
            `Room ${room.code} created & ${invites.length} invite(s) sent.`
          )
        );
      }
      playArcadeSound('success', muted);
    } catch (err) {
      playArcadeSound('error', muted);
      setError(err instanceof Error ? err.message : t('Gagal membuat room.', 'Failed to create room.'));
    } finally {
      setBusy(false);
    }
  };

  const handleInviteSingleUser = async (targetUser: ArcadeOnlineUserDto) => {
    if (!activeRoom || invitingUserId) return;
    setInvitingUserId(targetUser.userId);
    setError(null);
    try {
      const res = await sendArcadeInvitesApi({
        roomCode: activeRoom.code,
        targetUserId: targetUser.userId,
      });
      setOutgoingInvites(res.outgoing);
      if (res.invites.length > 0) {
        setNotice(
          t(
            `Undangan dikirim ke ${targetUser.displayName} (berlaku 60 detik).`,
            `Invite sent to ${targetUser.displayName} (valid 60s).`
          )
        );
        playArcadeSound('click', muted);
      } else if (res.errors && res.errors.length > 0) {
        setError(res.errors[0]);
      }
      void refreshOnlineUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Gagal mengirim undangan.', 'Failed to send invite.'));
    } finally {
      setInvitingUserId(null);
    }
  };

  const togglePreselectInvite = (userId: string) => {
    setSelectedInviteIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const inviteStatusBadge = (status?: ArcadeInviteStatus) => {
    if (!status) return null;
    if (status === 'pending') {
      return (
        <span className="rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
          {t('Menunggu', 'Pending')}
        </span>
      );
    }
    if (status === 'accepted') {
      return (
        <span className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
          {t('Diterima', 'Accepted')}
        </span>
      );
    }
    if (status === 'declined') {
      return (
        <span className="rounded-md border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
          {t('Ditolak', 'Declined')}
        </span>
      );
    }
    return (
      <span className="rounded-md border border-slate-500/40 bg-slate-700/40 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
        {t('Kedaluwarsa', 'Expired')}
      </span>
    );
  };

  const handleJoinRoom = async (code: string) => {
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const room = await joinArcadeRoomApi(code);
      setActiveRoom(room);
      setJoinCode('');
      playArcadeSound('success', muted);
    } catch (err) {
      playArcadeSound('error', muted);
      setError(err instanceof Error ? err.message : 'Gagal masuk room.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleOptIn = async () => {
    if (!activeRoom || busy) return;
    setBusy(true);
    try {
      const updated = await toggleArcadeOptInApi(activeRoom.code);
      setActiveRoom(updated);
      playArcadeSound('click', muted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal ubah status siap.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartMatch = async () => {
    if (!activeRoom || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await startArcadeRoomApi(activeRoom.code);
      setActiveRoom(updated);
      playArcadeSound('turn', muted);
    } catch (err) {
      playArcadeSound('error', muted);
      setError(err instanceof Error ? err.message : 'Gagal memulai game.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!activeRoom) return;
    const code = activeRoom.code;
    setActiveRoom(null);
    try {
      await leaveArcadeRoomApi(code);
      await refreshState();
    } catch {
      // Ignore leave error
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const openConfigModal = async () => {
    setError(null);
    try {
      const cfg = await fetchArcadeConfigApi();
      setAllowlistText(cfg.hotelIpAllowlist.join('\n'));
      setWindowsDraft(cfg.mealWindows.map((w) => ({ ...w })));
      if (cfg.geoFence) setGeoFenceDraft(cfg.geoFence);
      setConfigOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Gagal memuat pengaturan.', 'Failed to load settings.'));
    }
  };

  const handleCheckGeoOptIn = (adminOverride = false) => {
    setError(null);
    if (adminOverride) {
      setGeoChecking(true);
      void submitArcadeGeoCheckApi({ override: true })
        .then((res) => {
          setGeoStatus(res);
          setNotice(res.message);
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : t('Gagal override geo-tag.', 'Geo-tag override failed.'));
        })
        .finally(() => setGeoChecking(false));
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      void submitArcadeGeoCheckApi({}).then((res) => setGeoStatus(res));
      return;
    }

    setGeoChecking(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void submitArcadeGeoCheckApi({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
          timestampMs: pos.timestamp,
        })
          .then((res) => {
            setGeoStatus(res);
            setNotice(res.message);
          })
          .catch((err) => {
            setError(err instanceof Error ? err.message : t('Gagal verifikasi lokasi.', 'Location check failed.'));
          })
          .finally(() => setGeoChecking(false));
      },
      () => {
        void submitArcadeGeoCheckApi({})
          .then((res) => {
            setGeoStatus(res);
            setNotice(
              t(
                'Izin lokasi tidak diberikan. Geo-tagging hanya indikator pendukung (tidak memblokir akses).',
                'Location permission not granted. Geo-tagging is a supporting indicator only (does not block access).'
              )
            );
          })
          .finally(() => setGeoChecking(false));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      const list = allowlistText
        .split(/[\n,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      await saveArcadeConfigApi({
        hotelIpAllowlist: list,
        mealWindows: windowsDraft,
        geoFence: geoFenceDraft,
      });
      setConfigOpen(false);
      setNotice(
        t(
          'Pengaturan IP hotel, meal time, & geo-fence radius 20m disimpan.',
          'Hotel IP, meal windows, and 20m geo-fence settings saved.'
        )
      );
      await refreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Gagal menyimpan pengaturan.', 'Failed to save settings.'));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleForceRotate = async () => {
    setRotatingPack(true);
    try {
      const res = await rotateArcadePackApi();
      setNotice(`Pack soal & gambar diperbarui: ${res.packKey} (${res.source}).`);
      await refreshLeaderboardOnly();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memutar pack baru.');
    } finally {
      setRotatingPack(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-xs text-slate-300 gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-[#E5C158]" />
        Memuat Break Arcade...
      </div>
    );
  }

  const isHost = Boolean(activeRoom && me && activeRoom.hostUserId === me.userId);
  const myPlayer = activeRoom?.players.find((p) => p.userId === me?.userId);
  const readyCount = activeRoom?.optedInCount ?? 0;
  const minNeeded = activeRoom?.minPlayers ?? 4;
  const canStart = isHost && readyCount >= minNeeded;

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4 pb-8">
      {/* Header */}
      <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/40 flex items-center justify-center shrink-0">
              <Gamepad2 className="w-5 h-5 text-[#E5C158]" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                Break Arcade
              </h1>
              <p className="text-xs text-slate-300">
                Arena istirahat 100% sesama karyawan (tanpa bot) · {me?.name} ({me?.department})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#14305A] px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
              title={muted ? 'Aktifkan efek suara' : 'Bisukan efek suara'}
            >
              {muted ? (
                <VolumeX className="w-4 h-4 text-slate-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-300" />
              )}
              {muted ? 'Suara Mati' : 'Suara Aktif'}
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => void openConfigModal()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#14305A] px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-[#E5C158]" />
                Atur Gate
              </button>
            )}

            <button
              type="button"
              onClick={() => void refreshState()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#14305A] px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Segarkan
            </button>
          </div>
        </div>

        {/* Access Gate Status Bar */}
        {access && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
              access.allowed
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                : 'border-rose-400/45 bg-rose-500/15 text-rose-100'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {access.allowed ? (
                <Wifi className="w-4 h-4 shrink-0 text-emerald-300" />
              ) : (
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-300" />
              )}
              <span className="min-w-0">
                {access.allowed
                  ? access.isHotelNetwork
                    ? `Wi-Fi Hotel aktif · ${access.activeWindow || 'Meal Time aktif'}`
                    : 'Di luar jaringan Wi-Fi hotel · Bebas akses kapan saja'
                  : access.reason}
              </span>
            </div>
            <span className="font-mono text-[11px] shrink-0 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              {access.currentTimeWita}
            </span>
          </div>
        )}

        {/* Supporting Geo-Tagging Layer (Radius 20m, never hard-blocks alone) */}
        <div className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <MapPin
              className={`w-4 h-4 shrink-0 ${
                geoStatus?.inChargeIndicator ? 'text-emerald-300' : 'text-[#E5C158]'
              }`}
            />
            <span className="text-slate-200 min-w-0">
              {geoStatus ? (
                <>
                  <strong
                    className={
                      geoStatus.inChargeIndicator ? 'text-emerald-300' : 'text-amber-200'
                    }
                  >
                    {geoStatus.status === 'inside_20m'
                      ? t(`In-Charge / Area Hotel (≤ ${geoStatus.radiusMeters}m)`, `In-Charge / Hotel Area (≤ ${geoStatus.radiusMeters}m)`)
                      : geoStatus.status === 'override'
                        ? t('Admin Override Aktif', 'Admin Override Active')
                        : geoStatus.status === 'outside'
                          ? t(`Di Luar Radius ${geoStatus.radiusMeters}m`, `Outside ${geoStatus.radiusMeters}m Radius`)
                          : geoStatus.status === 'stale'
                            ? t('GPS Kedaluwarsa', 'GPS Stale')
                            : t('Indikator Lokasi Opsional', 'Optional Location Indicator')}
                  </strong>
                  {geoStatus.distanceMeters !== null ? ` · ${geoStatus.distanceMeters}m` : ''}
                  {geoStatus.accuracyMeters !== null ? ` (±${Math.round(geoStatus.accuracyMeters)}m)` : ''}
                  {' · '}
                  <span className="text-slate-400">
                    {t('Pendukung IP (tidak memblokir keras)', 'Supports IP gate (no hard block)')}
                  </span>
                </>
              ) : (
                <span className="text-slate-300">
                  {t(
                    'Geo-tagging radius 20m (opsional, pendukung IP hotel — tidak memblokir akses sendiri).',
                    '20m radius geo-tagging (optional, supports hotel IP gate — never blocks alone).'
                  )}
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={geoChecking}
              onClick={() => handleCheckGeoOptIn(false)}
              className="rounded-lg border border-[#2C4E80] bg-[#132C52] hover:bg-[#193A6C] disabled:opacity-60 px-2.5 py-1 text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {geoChecking ? <Loader2 className="w-3 h-3 animate-spin" /> : <MapPin className="w-3 h-3 text-[#E5C158]" />}
              {t('Cek Lokasi (20m)', 'Check Location (20m)')}
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={geoChecking}
                onClick={() => handleCheckGeoOptIn(true)}
                className="rounded-lg border border-amber-400/40 bg-amber-500/10 hover:bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 cursor-pointer"
              >
                {t('Override Admin', 'Admin Override')}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-100 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Blocked by Hotel Wi-Fi outside Meal Time */}
      {access && !access.allowed && (
        <div className="rounded-2xl border border-rose-400/40 bg-[#0E2242] p-6 text-center space-y-2">
          <ShieldAlert className="w-10 h-10 text-rose-300 mx-auto" />
          <h2 className="text-base font-bold text-white">
            Akses Break Arcade Dibatasi di Jam Kerja
          </h2>
          <p className="text-xs text-slate-300 max-w-lg mx-auto">
            {access.reason}
          </p>
        </div>
      )}

      {/* Active Room View */}
      {access?.allowed && activeRoom && (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E3A63] pb-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="rounded-xl bg-[#C9A227]/15 border border-[#C9A227]/45 px-2.5 py-1 text-xs font-bold text-[#E5C158]">
                {gameMeta(activeRoom.game).label}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode(activeRoom.code)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#091830] px-2.5 py-1 text-xs font-mono font-bold text-white cursor-pointer"
              >
                Kode: {activeRoom.code}
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
              <span className="text-[11px] text-slate-300 inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#E5C158]" />
                {readyCount}/{minNeeded} siap
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleLeaveRoom()}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-400/35 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar Room
            </button>
          </div>

          {activeRoom.invalidForLeaderboard && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-amber-300" />
              <span>
                {t('Match ini ditandai', 'This match is marked')}{' '}
                <strong>{t('invalid untuk leaderboard', 'invalid for leaderboard')}</strong>:{' '}
                {activeRoom.invalidReason}
              </span>
            </div>
          )}

          {/* Push-to-Talk Voice Chat (Mute Default, especially UNO & Tebak Gambar) */}
          {me && (
            <ArcadePttBar
              roomCode={activeRoom.code}
              meUserId={me.userId}
              peerUserIds={activeRoom.players.map((p) => p.userId)}
              sendWsMessage={sendWsMessage}
              incomingEvent={pttIncoming}
              highlightMode={activeRoom.game === 'uno' || activeRoom.game === 'guess'}
            />
          )}

          {/* Room Lobby (Waiting for players) */}
          {activeRoom.status === 'lobby' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {activeRoom.players.map((pl) => (
                  <div
                    key={pl.userId}
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      pl.optedIn
                        ? 'border-emerald-400/40 bg-emerald-500/10'
                        : 'border-[#1E3A63] bg-[#091830]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {pl.name}
                        {pl.userId === activeRoom.hostUserId ? ' (Host)' : ''}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">{pl.department}</p>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border shrink-0 ${
                        pl.optedIn
                          ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-500/40 bg-slate-700/40 text-slate-300'
                      }`}
                    >
                      {pl.optedIn ? 'SIAP' : 'BELUM'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleOptIn()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#2C4E80] bg-[#0B1D39] hover:bg-[#14305A] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <Check className="w-4 h-4 text-emerald-300" />
                  {myPlayer?.optedIn ? 'Batal Siap (Opt-out)' : 'Saya Siap (Opt-in)'}
                </button>

                {isHost ? (
                  <button
                    type="button"
                    disabled={!canStart || busy}
                    onClick={() => void handleStartMatch()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-50 px-5 py-2 text-xs font-bold text-[#0B1D39] cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    Mulai Game ({readyCount}/{minNeeded})
                  </button>
                ) : (
                  <span className="text-xs text-slate-300">
                    Menunggu host memulai game ({readyCount}/{minNeeded} pemain siap)...
                  </span>
                )}
              </div>

              {/* Invite Online Employees inside Room Lobby */}
              <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-[#E5C158]" />
                    <h3 className="text-xs font-bold text-white">
                      {t('Undang Karyawan Online', 'Invite Online Staff')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void refreshOnlineUsers()}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {t('Segarkan', 'Refresh')}
                  </button>
                </div>

                {onlineUsers.filter((u) => !u.isMe).length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    {t(
                      'Belum ada karyawan lain yang online. Bagikan kode room di atas sebagai alternatif.',
                      'No other staff online right now. Share the room code above as a fallback.'
                    )}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {onlineUsers
                      .filter((u) => !u.isMe)
                      .map((u) => {
                        const alreadyInThisRoom = activeRoom.players.some(
                          (p) => p.userId === u.userId
                        );
                        const latestOut = outgoingInvites.find(
                          (inv) => inv.inviteeUserId === u.userId
                        );
                        const effectiveInvStatus = latestOut?.status ?? u.inviteStatus;
                        const isPending = effectiveInvStatus === 'pending';
                        const isFull = activeRoom.players.length >= activeRoom.maxPlayers;
                        return (
                          <div
                            key={u.userId}
                            className="rounded-xl border border-[#1E3A63] bg-[#0B1B36] px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  aria-hidden="true"
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    u.status === 'active' ? 'bg-emerald-400' : 'bg-amber-400'
                                  }`}
                                />
                                <p className="text-xs font-semibold text-white truncate">
                                  {u.displayName}
                                </p>
                              </div>
                              <p className="text-[10px] text-slate-400 truncate mt-0.5">
                                {u.roleLabel} ·{' '}
                                {u.arcadeState === 'in_game'
                                  ? t('Sedang Main', 'In Game')
                                  : u.arcadeState === 'in_lobby'
                                    ? t(`Di Room ${u.currentRoomCode || ''}`, `In Room ${u.currentRoomCode || ''}`)
                                    : t('Tersedia', 'Available')}
                              </p>
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {alreadyInThisRoom ? (
                                <span className="text-[10px] font-bold text-emerald-300">
                                  {t('Di Room', 'Joined')}
                                </span>
                              ) : (
                                <>
                                  {inviteStatusBadge(effectiveInvStatus)}
                                  <button
                                    type="button"
                                    disabled={
                                      isFull || isPending || invitingUserId === u.userId
                                    }
                                    onClick={() => void handleInviteSingleUser(u)}
                                    className="rounded-lg bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-45 px-2.5 py-1 text-[10px] font-bold text-[#0B1D39] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {invitingUserId === u.userId ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Send className="w-3 h-3" />
                                    )}
                                    {isPending
                                      ? t('Terkirim', 'Sent')
                                      : t('Undang', 'Invite')}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Game Engines */}
          {activeRoom.status !== 'lobby' && activeRoom.game === 'uno' && me && (
            <UnoGameView
              room={activeRoom}
              myUserId={me.userId}
              muted={muted}
              onRoomUpdate={setActiveRoom}
              onError={setError}
            />
          )}
          {activeRoom.status !== 'lobby' && activeRoom.game === 'trivia' && me && (
            <TriviaGameView
              room={activeRoom}
              myUserId={me.userId}
              muted={muted}
              onRoomUpdate={setActiveRoom}
              onError={setError}
            />
          )}
          {activeRoom.status !== 'lobby' && activeRoom.game === 'guess' && me && (
            <GuessPictureGameView
              room={activeRoom}
              myUserId={me.userId}
              muted={muted}
              onRoomUpdate={setActiveRoom}
              onError={setError}
            />
          )}
        </div>
      )}

      {/* Lobby + Game Picker (when not in room) */}
      {access?.allowed && !activeRoom && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4">
          <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold text-white">Buat Room Baru (Sesama Karyawan)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(['uno', 'trivia', 'guess'] as const).map((g) => {
                const meta = gameMeta(g);
                const Icon = meta.icon;
                return (
                  <button
                    key={g}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateRoom(g)}
                    className={`rounded-2xl border p-4 text-left space-y-2 transition-transform hover:-translate-y-0.5 cursor-pointer ${meta.accent}`}
                  >
                    <Icon className="w-6 h-6" />
                    <div>
                      <p className="text-sm font-bold text-white">{meta.label}</p>
                      <p className="text-[11px] opacity-90 leading-snug mt-0.5">{meta.desc}</p>
                    </div>
                    <p className="text-[10px] font-bold uppercase tracking-wide pt-1">
                      {meta.minLabel}
                    </p>
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleJoinRoom(joinCode);
              }}
              className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#1E3A63]"
            >
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="Masukkan kode room (mis. AB12CD)"
                maxLength={8}
                className="flex-1 rounded-xl border border-[#2C4E80] bg-[#091830] px-3 py-2 text-xs font-mono uppercase text-white placeholder-slate-400 focus:border-[#C9A227] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy || !joinCode.trim()}
                className="rounded-xl bg-[#C9A227] hover:bg-[#d8b33b] disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#0B1D39] cursor-pointer"
              >
                Gabung Room
              </button>
            </form>

            {/* Optional Multi-Select Online Staff before creating room */}
            <div className="rounded-xl border border-[#1E3A63] bg-[#091830] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-[#E5C158]" />
                  <span className="text-[11px] font-bold text-white">
                    {t('Karyawan Online (pilih untuk langsung undang saat buat room)', 'Online Staff (select to auto-invite on room create)')}
                  </span>
                </div>
                {selectedInviteIds.length > 0 && (
                  <span className="rounded-md bg-[#C9A227]/20 border border-[#C9A227]/45 px-2 py-0.5 text-[10px] font-bold text-[#E5C158]">
                    {selectedInviteIds.length} {t('dipilih', 'selected')}
                  </span>
                )}
              </div>

              {onlineUsers.filter((u) => !u.isMe).length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  {t(
                    'Belum ada rekan kerja lain yang online saat ini. Anda tetap dapat membuat room dan membagikan kode room.',
                    'No other colleagues online right now. You can still create a room and share the code.'
                  )}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {onlineUsers
                    .filter((u) => !u.isMe)
                    .map((u) => {
                      const checked = selectedInviteIds.includes(u.userId);
                      return (
                        <button
                          key={u.userId}
                          type="button"
                          onClick={() => togglePreselectInvite(u.userId)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#C9A227] bg-[#C9A227]/20 text-white font-semibold'
                              : 'border-[#254578] bg-[#0B1B36] text-slate-300 hover:text-white'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-2 h-2 rounded-full ${
                              u.status === 'active' ? 'bg-emerald-400' : 'bg-amber-400'
                            }`}
                          />
                          <span>{u.displayName}</span>
                          <span className="text-[10px] text-slate-400">
                            (
                            {u.arcadeState === 'in_game'
                              ? t('In-game', 'In-game')
                              : u.arcadeState === 'in_lobby'
                                ? u.currentRoomCode || 'Lobby'
                                : t('Tersedia', 'Available')}
                            )
                          </span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          </div>

          {/* Active Lobby Rooms */}
          <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-white">Room Aktif (Opt-In Lobby)</h2>
            {lobbyRooms.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#2C4E80] bg-[#091830] py-8 text-center text-xs text-slate-400">
                Belum ada room aktif. Buat room baru dan ajak rekan kerja Anda!
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {lobbyRooms.map((rm) => {
                  const meta = gameMeta(rm.game);
                  return (
                    <div
                      key={rm.code}
                      className="rounded-xl border border-[#1E3A63] bg-[#091830] px-3 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {meta.label}{' '}
                          <span className="font-mono text-[#E5C158] ml-1">{rm.code}</span>
                        </p>
                        <p className="text-[10px] text-slate-400 truncate">
                          Host: {rm.hostName} · {rm.optedInCount}/{rm.minPlayers} siap (
                          {rm.status === 'lobby' ? 'Menunggu' : 'Berjalan'})
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busy || rm.status !== 'lobby'}
                        onClick={() => void handleJoinRoom(rm.code)}
                        className="rounded-lg bg-[#C9A227] disabled:opacity-40 px-3 py-1.5 text-[11px] font-bold text-[#0B1D39] shrink-0 cursor-pointer"
                      >
                        {rm.status === 'lobby' ? 'Gabung' : 'Main'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Leaderboard & Monthly Champions */}
      {leaderboard && (
        <div className="rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="w-5 h-5 text-[#E5C158]" />
              <div>
                <h2 className="text-sm font-bold text-white">
                  Papan Skor &amp; Juara ({leaderboard.activeMonth})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Pack aktif: <span className="font-mono text-slate-200">{leaderboard.packInfo.packKey}</span>{' '}
                  · reset skor otomatis tiap awal bulan (WITA)
                </p>
              </div>
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setBoardTab('top10')}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                  boardTab === 'top10'
                    ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
                    : 'bg-[#091830] border-[#1E3A63] text-slate-200'
                }`}
              >
                Top 10 Bulan Ini
              </button>
              <button
                type="button"
                onClick={() => setBoardTab('champions')}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                  boardTab === 'champions'
                    ? 'bg-[#C9A227] border-[#C9A227] text-[#0B1D39]'
                    : 'bg-[#091830] border-[#1E3A63] text-slate-200'
                }`}
              >
                Juara 12 Bulan
              </button>
            </div>
          </div>

          {boardTab === 'top10' ? (
            <div className="space-y-2">
              {leaderboard.top10.length === 0 ? (
                <div className="rounded-xl border border-[#1E3A63] bg-[#091830] py-8 text-center text-xs text-slate-400">
                  Belum ada skor bulan ini. Mainkan UNO, Trivia, atau Tebak Gambar sampai selesai untuk masuk Top 10!
                </div>
              ) : (
                <div className="rounded-xl border border-[#1E3A63] overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[#0B1D39] text-slate-300">
                      <tr>
                        <th className="text-left px-3 py-2 w-14">Rank</th>
                        <th className="text-left px-3 py-2">Nama &amp; Dept</th>
                        <th className="text-right px-3 py-2 w-24">Menang</th>
                        <th className="text-right px-3 py-2 w-24">Poin</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E3A63]/70">
                      {leaderboard.top10.map((row) => (
                        <tr
                          key={row.userId}
                          className={
                            row.isMe ? 'bg-[#C9A227]/15 text-white' : 'bg-[#091830] text-slate-200'
                          }
                        >
                          <td className="px-3 py-2 font-bold text-[#E5C158]">
                            #{row.rank}
                          </td>
                          <td className="px-3 py-2">
                            <span className="font-semibold text-white">
                              {row.name}
                              {row.isMe ? ' (Anda)' : ''}
                            </span>
                            <span className="text-slate-400 ml-1.5">{row.department}</span>
                          </td>
                          <td className="px-3 py-2 text-right text-slate-300">
                            {row.wins}x
                          </td>
                          <td className="px-3 py-2 text-right font-bold text-[#E5C158]">
                            {row.points}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {leaderboard.myEntry && leaderboard.myEntry.rank > 10 && (
                <div className="rounded-xl border border-[#C9A227]/50 bg-[#C9A227]/10 px-3.5 py-2 flex items-center justify-between text-xs">
                  <span className="text-white">
                    Posisi Anda: <strong>#{leaderboard.myEntry.rank}</strong> ·{' '}
                    {leaderboard.myEntry.name} ({leaderboard.myEntry.department})
                  </span>
                  <span className="font-bold text-[#E5C158]">
                    {leaderboard.myEntry.points} poin
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {leaderboard.champions12.map((slot) => (
                <div
                  key={slot.period}
                  className={`rounded-xl border p-3 space-y-1 ${
                    slot.isCurrentMonth
                      ? 'border-[#C9A227]/60 bg-[#C9A227]/10'
                      : 'border-[#1E3A63] bg-[#091830]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#E5C158]">
                      {MONTH_NAMES[slot.month - 1]} {slot.year}
                    </span>
                    {slot.champion && <Crown className="w-3.5 h-3.5 text-[#E5C158]" />}
                  </div>
                  {slot.champion ? (
                    <>
                      <p className="text-xs font-bold text-white truncate">
                        {slot.champion.name}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {slot.champion.department} · {slot.champion.points} pts
                      </p>
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      {slot.isCurrentMonth ? 'Sedang berjalan' : 'Belum ada data'}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Admin Gate & Pack Config Modal */}
      {configOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#2C4E80] bg-[#0E2242] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Pengaturan Break Arcade</h3>
              <button
                type="button"
                onClick={() => setConfigOpen(false)}
                className="p-1 text-slate-300 hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-slate-300">
                Allowlist IP / CIDR Wi-Fi Hotel (satu per baris)
              </label>
              <textarea
                rows={3}
                value={allowlistText}
                onChange={(e) => setAllowlistText(e.target.value)}
                placeholder={'192.168.50.0/24\n203.0.113.10'}
                className="w-full rounded-xl border border-[#2C4E80] bg-[#091830] px-3 py-2 text-xs font-mono text-white"
              />
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-300">
                Jadwal Meal Time WITA (mendukung overnight seperti 17:00–07:00)
              </p>
              {windowsDraft.map((w, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_80px_80px] gap-2">
                  <input
                    type="text"
                    value={w.label}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWindowsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, label: val } : x))
                      );
                    }}
                    className="rounded-lg border border-[#2C4E80] bg-[#091830] px-2 py-1 text-xs text-white"
                  />
                  <input
                    type="time"
                    value={w.startTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWindowsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, startTime: val } : x))
                      );
                    }}
                    className="rounded-lg border border-[#2C4E80] bg-[#091830] px-1.5 py-1 text-xs text-white"
                  />
                  <input
                    type="time"
                    value={w.endTime}
                    onChange={(e) => {
                      const val = e.target.value;
                      setWindowsDraft((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, endTime: val } : x))
                      );
                    }}
                    className="rounded-lg border border-[#2C4E80] bg-[#091830] px-1.5 py-1 text-xs text-white"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-[#1E3A63]">
              <label className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-200 cursor-pointer">
                <span>
                  {t('Geo-Tagging Pendukung (Radius / Jari-jari)', 'Supporting Geo-Tagging (Radius)')}
                </span>
                <input
                  type="checkbox"
                  checked={geoFenceDraft.enabled}
                  onChange={(e) =>
                    setGeoFenceDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="accent-[#C9A227]"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="block space-y-0.5">
                  <span className="text-[10px] text-slate-400">Latitude</span>
                  <input
                    type="number"
                    step="0.0001"
                    value={geoFenceDraft.hotelLat}
                    onChange={(e) =>
                      setGeoFenceDraft((prev) => ({
                        ...prev,
                        hotelLat: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-lg border border-[#2C4E80] bg-[#091830] px-2 py-1 text-xs text-white"
                  />
                </label>
                <label className="block space-y-0.5">
                  <span className="text-[10px] text-slate-400">Longitude</span>
                  <input
                    type="number"
                    step="0.0001"
                    value={geoFenceDraft.hotelLng}
                    onChange={(e) =>
                      setGeoFenceDraft((prev) => ({
                        ...prev,
                        hotelLng: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-lg border border-[#2C4E80] bg-[#091830] px-2 py-1 text-xs text-white"
                  />
                </label>
                <label className="block space-y-0.5">
                  <span className="text-[10px] text-slate-400">{t('Radius (m)', 'Radius (m)')}</span>
                  <input
                    type="number"
                    min={5}
                    max={500}
                    value={geoFenceDraft.radiusMeters}
                    onChange={(e) =>
                      setGeoFenceDraft((prev) => ({
                        ...prev,
                        radiusMeters: Number(e.target.value) || 20,
                      }))
                    }
                    className="w-full rounded-lg border border-[#2C4E80] bg-[#091830] px-2 py-1 text-xs text-white"
                  />
                </label>
              </div>
              <p className="text-[10px] text-slate-400">
                {t(
                  'Default: Aston Inn Mataram (-8.5892, 116.1225), jari-jari 20m. Hanya sebagai indikator pendukung (tidak memblokir keras sendiri).',
                  'Default: Aston Inn Mataram (-8.5892, 116.1225), 20m radius. Supporting indicator only (never hard-blocks alone).'
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1E3A63]">
              <button
                type="button"
                disabled={rotatingPack}
                onClick={() => void handleForceRotate()}
                className="inline-flex items-center gap-1 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-100 cursor-pointer"
              >
                {rotatingPack ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Putar Pack 48h Sekarang
              </button>
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleSaveConfig()}
                className="rounded-xl bg-[#C9A227] px-4 py-2 text-xs font-bold text-[#0B1D39] cursor-pointer"
              >
                {savingConfig ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
