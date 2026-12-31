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
  Play,
  RefreshCw,
  Settings,
  ShieldAlert,
  Trophy,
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
  fetchArcadeRoomApi,
  fetchArcadeState,
  joinArcadeRoomApi,
  leaveArcadeRoomApi,
  rotateArcadePackApi,
  saveArcadeConfigApi,
  startArcadeRoomApi,
  toggleArcadeOptInApi,
  type ArcadeAccessDto,
  type ArcadeGameType,
  type ArcadeLeaderboardDto,
  type ArcadeLobbyRoomDto,
  type ArcadeMealWindowDto,
  type ArcadeRoomDto,
} from '../../services/arcadeClient';
import { GuessPictureGameView } from './GuessPictureGameView';
import { TriviaGameView } from './TriviaGameView';
import { UnoGameView } from './UnoGameView';
import { playArcadeSound } from './arcadeSound';

interface BreakArcadeWorkspaceProps {
  isAdmin?: boolean;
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
        minLabel: 'Min. 4 pemain',
        icon: HelpCircle,
        accent: 'border-sky-400/40 bg-sky-500/10 text-sky-200',
      };
    case 'guess':
      return {
        label: 'Tebak Gambar',
        desc: 'Gambar internal anti-broken, tebak tercepat menang',
        minLabel: 'Min. 4 pemain',
        icon: ImageIcon,
        accent: 'border-amber-400/40 bg-amber-500/10 text-amber-200',
      };
  }
}

export const BreakArcadeWorkspace: React.FC<BreakArcadeWorkspaceProps> = ({
  isAdmin = false,
}) => {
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

  // Admin settings modal
  const [configOpen, setConfigOpen] = useState(false);
  const [allowlistText, setAllowlistText] = useState('');
  const [windowsDraft, setWindowsDraft] = useState<ArcadeMealWindowDto[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [rotatingPack, setRotatingPack] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomCodeRef = useRef<string | undefined>(undefined);
  activeRoomCodeRef.current = activeRoom?.code;

  const refreshState = useCallback(async () => {
    try {
      const data = await fetchArcadeState();
      setAccess(data.access);
      setMe(data.me);
      setLobbyRooms(data.lobbyRooms);
      setActiveRoom(data.activeRoom);
      setLeaderboard(data.leaderboard);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat Break Arcade.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshLeaderboardOnly = useCallback(async () => {
    try {
      const lb = await fetchArcadeLeaderboard();
      setLeaderboard(lb);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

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
      const room = await createArcadeRoomApi(game);
      setActiveRoom(room);
      playArcadeSound('success', muted);
    } catch (err) {
      playArcadeSound('error', muted);
      setError(err instanceof Error ? err.message : 'Gagal membuat room.');
    } finally {
      setBusy(false);
    }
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
      setConfigOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengaturan.');
    }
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
      });
      setConfigOpen(false);
      setNotice('Pengaturan IP hotel & meal time Break Arcade disimpan.');
      await refreshState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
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
                Match ini ditandai <strong>invalid untuk leaderboard</strong>:{' '}
                {activeRoom.invalidReason}
              </span>
            </div>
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
