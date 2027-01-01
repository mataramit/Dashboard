import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, ShieldAlert, Volume2, VolumeX } from 'lucide-react';
import { useAppLocale } from '../../i18n/LocaleContext';

export interface ArcadePttSignalEvent {
  type: 'ptt:speaking' | 'ptt:signal';
  roomCode?: string;
  userId?: string;
  displayName?: string;
  speaking?: boolean;
  fromUserId?: string;
  fromName?: string;
  signal?: {
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  };
}

interface ArcadePttBarProps {
  roomCode: string;
  meUserId: string;
  peerUserIds: string[];
  sendWsMessage: (payload: Record<string, unknown>) => void;
  incomingEvent: ArcadePttSignalEvent | null;
  highlightMode?: boolean;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export const ArcadePttBar: React.FC<ArcadePttBarProps> = ({
  roomCode,
  meUserId,
  peerUserIds,
  sendWsMessage,
  incomingEvent,
  highlightMode = false,
}) => {
  const { t } = useAppLocale();
  const [micReady, setMicReady] = useState(false);
  const [isTalking, setIsTalking] = useState(false);
  const [muteAll, setMuteAll] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [speakers, setSpeakers] = useState<Record<string, { name: string; at: number }>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      peersRef.current.delete(peerId);
    }
    const el = audioElsRef.current.get(peerId);
    if (el) {
      el.pause();
      el.srcObject = null;
      audioElsRef.current.delete(peerId);
    }
  }, []);

  const ensurePeer = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getAudioTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }
      pc.onicecandidate = (evt) => {
        if (evt.candidate) {
          sendWsMessage({
            type: 'ptt:signal',
            roomCode,
            targetUserId: peerId,
            signal: { candidate: evt.candidate.toJSON() },
          });
        }
      };
      pc.ontrack = (evt) => {
        const stream = evt.streams[0];
        if (!stream) return;
        let el = audioElsRef.current.get(peerId);
        if (!el) {
          el = new Audio();
          el.autoplay = true;
          audioElsRef.current.set(peerId, el);
        }
        el.srcObject = stream;
        el.muted = muteAll;
        void el.play().catch(() => undefined);
      };
      peersRef.current.set(peerId, pc);
      return pc;
    },
    [muteAll, roomCode, sendWsMessage]
  );

  // Sync muteAll to remote audio elements
  useEffect(() => {
    for (const el of audioElsRef.current.values()) {
      el.muted = muteAll;
    }
  }, [muteAll]);

  // Prune stale speaker indicators every 2s
  useEffect(() => {
    const id = window.setInterval(() => {
      const cutoff = Date.now() - 4500;
      setSpeakers((prev) => {
        let changed = false;
        const next: Record<string, { name: string; at: number }> = {};
        for (const [uid, info] of Object.entries(prev)) {
          if (info.at >= cutoff) next[uid] = info;
          else changed = true;
        }
        return changed ? next : prev;
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, []);

  // Cleanup when leaving room / unmount
  useEffect(() => {
    return () => {
      for (const peerId of Array.from(peersRef.current.keys())) {
        cleanupPeer(peerId);
      }
      if (localStreamRef.current) {
        for (const tr of localStreamRef.current.getTracks()) tr.stop();
        localStreamRef.current = null;
      }
    };
  }, [roomCode, cleanupPeer]);

  // Handle incoming WS signaling events
  useEffect(() => {
    if (!incomingEvent) return;
    if (incomingEvent.type === 'ptt:speaking' && incomingEvent.userId) {
      const uid = incomingEvent.userId;
      if (incomingEvent.speaking) {
        setSpeakers((prev) => ({
          ...prev,
          [uid]: { name: incomingEvent.displayName || uid, at: Date.now() },
        }));
      } else {
        setSpeakers((prev) => {
          if (!prev[uid]) return prev;
          const next = { ...prev };
          delete next[uid];
          return next;
        });
      }
      return;
    }

    if (
      incomingEvent.type === 'ptt:signal' &&
      incomingEvent.fromUserId &&
      incomingEvent.signal
    ) {
      const peerId = incomingEvent.fromUserId;
      const sig = incomingEvent.signal;
      void (async () => {
        try {
          const pc = ensurePeer(peerId);
          if (sig.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
            if (sig.sdp.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              sendWsMessage({
                type: 'ptt:signal',
                roomCode,
                targetUserId: peerId,
                signal: { sdp: pc.localDescription },
              });
            }
          } else if (sig.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.candidate));
          }
        } catch {
          // Ignore transient WebRTC negotiation errors
        }
      })();
    }
  }, [incomingEvent, ensurePeer, roomCode, sendWsMessage]);

  const enableMic = useCallback(async (): Promise<boolean> => {
    if (localStreamRef.current) return true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError(
        t('Browser tidak mendukung mikrofon WebRTC.', 'Browser does not support WebRTC microphone.')
      );
      return false;
    }
    try {
      setMicError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      // Default MUTED — only enabled while holding Push-to-Talk
      for (const track of stream.getAudioTracks()) {
        track.enabled = false;
      }
      localStreamRef.current = stream;
      setMicReady(true);

      // Initiate offers to other peers in the room
      for (const pid of peerUserIds) {
        if (!pid || pid === meUserId) continue;
        const pc = ensurePeer(pid);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWsMessage({
            type: 'ptt:signal',
            roomCode,
            targetUserId: pid,
            signal: { sdp: pc.localDescription },
          });
        } catch {
          // Ignore individual peer error
        }
      }
      return true;
    } catch {
      setMicError(
        t(
          'Izin mikrofon ditolak. Push-to-Talk tetap nonaktif.',
          'Microphone permission denied. Push-to-Talk remains off.'
        )
      );
      return false;
    }
  }, [ensurePeer, meUserId, peerUserIds, roomCode, sendWsMessage, t]);

  const startTalking = useCallback(async () => {
    const ok = await enableMic();
    if (!ok || !localStreamRef.current) return;
    for (const track of localStreamRef.current.getAudioTracks()) {
      track.enabled = true;
    }
    setIsTalking(true);
    sendWsMessage({ type: 'ptt:speaking', roomCode, speaking: true });
  }, [enableMic, roomCode, sendWsMessage]);

  const stopTalking = useCallback(() => {
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = false;
      }
    }
    setIsTalking(false);
    sendWsMessage({ type: 'ptt:speaking', roomCode, speaking: false });
  }, [roomCode, sendWsMessage]);

  const activeSpeakerNames = Object.values(speakers).map((s) => s.name);

  return (
    <div
      className={`rounded-xl border p-3 space-y-2 ${
        highlightMode
          ? 'border-[#C9A227]/45 bg-[#0A1A33]'
          : 'border-[#1E3A63] bg-[#091830]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onPointerDown={() => void startTalking()}
            onPointerUp={stopTalking}
            onPointerLeave={isTalking ? stopTalking : undefined}
            onPointerCancel={stopTalking}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 select-none touch-none cursor-pointer transition-colors ${
              isTalking
                ? 'bg-emerald-500 border-emerald-300 text-[#051F16] shadow-lg shadow-emerald-500/20'
                : 'bg-[#132C52] border-[#2C4E80] text-slate-100 hover:bg-[#193A6C]'
            }`}
            title={t(
              'Tahan untuk bicara (default mute)',
              'Hold to talk (muted by default)'
            )}
          >
            {isTalking ? <Mic className="w-4 h-4 animate-pulse" /> : <MicOff className="w-4 h-4 text-slate-300" />}
            <span>
              {isTalking
                ? t('Sedang Bicara...', 'Talking...')
                : t('Tahan untuk Bicara (PTT)', 'Hold to Talk (PTT)')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMuteAll((v) => !v)}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              muteAll
                ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                : 'bg-[#0E2242] border-[#254578] text-slate-200 hover:bg-[#14305A]'
            }`}
          >
            {muteAll ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{muteAll ? t('Mute All Aktif', 'All Muted') : t('Mute All', 'Mute All')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {activeSpeakerNames.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-200">
              <Volume2 className="w-3 h-3 animate-pulse" />
              {t('Bicara:', 'Speaking:')} {activeSpeakerNames.join(', ')}
            </span>
          ) : (
            <span className="text-slate-400">
              {micReady
                ? t('Mic siap (Mute default)', 'Mic ready (Muted by default)')
                : t('Mic nonaktif (Mute default)', 'Mic off (Muted by default)')}
            </span>
          )}
        </div>
      </div>

      {micError && (
        <p className="text-[11px] text-amber-200">{micError}</p>
      )}

      <p className="text-[10px] text-slate-400 flex items-start gap-1.5">
        <ShieldAlert className="w-3.5 h-3.5 text-[#E5C158] shrink-0 mt-0.5" />
        <span>
          {t(
            'Catatan privasi area kerja hotel: Audio dikirim langsung peer-to-peer (tidak direkam/disimpan di server). Gunakan PTT secukupnya dengan volume sopan di area staf.',
            'Hotel workspace privacy notice: Audio is peer-to-peer only (never recorded or stored on server). Use PTT respectfully with low volume in staff areas.'
          )}
        </span>
      </p>
    </div>
  );
};
