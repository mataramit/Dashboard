import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Keyboard,
  Mic,
  Send,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getBilingualLanguageByCode,
  normalizeBilingualCode,
} from '../constants/languages';
import type { AppTranslation } from '../i18n/appTranslations';
import {
  processVoiceTurn,
  speakTranslatedText,
  stopSpeaking,
  translateText,
  unlockTranslatorAudioPlayback,
} from '../services/translatorService';
import type { SupportedLocale } from '../types/fleet';
import { LanguageDropdown } from './LanguageDropdown';

interface TranslatorPanelProps {
  t: AppTranslation['translator'];
  locale: SupportedLocale;
}

interface SessionHistoryEntry {
  id: string;
  sourceLang: string;
  targetLang: string;
  sourceText: string;
  translatedText: string;
  timestamp: string;
}

type ListenMode = 'continuous' | 'single';
type TurnDirection = 'forward' | 'reverse';

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  }
}

const SESSION_HISTORY_KEY = 'aston_inn_mataram_session_history_v1';
const SILENCE_HOLD_MS = 2000; // 2 seconds silence pause before translating

function loadSessionHistory(): SessionHistoryEntry[] {
  try {
    const raw = sessionStorage.getItem(SESSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SessionHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

export const TranslatorPanel: React.FC<TranslatorPanelProps> = ({ t }) => {
  const [sourceLang, setSourceLang] = useState<string>('id');
  const [targetLang, setTargetLang] = useState<string>('en');
  const [turnDirection, setTurnDirection] = useState<TurnDirection>('forward');
  const [listenMode, setListenMode] = useState<ListenMode>('continuous');
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);
  const [showTextInput, setShowTextInput] = useState<boolean>(false);
  const [manualText, setManualText] = useState<string>('');

  const [isListening, setIsListening] = useState<boolean>(false);
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [silenceCountdownMs, setSilenceCountdownMs] = useState<number | null>(null);

  const [lastTranslatedPair, setLastTranslatedPair] = useState<{
    from: string;
    to: string;
  }>({ from: 'id', to: 'en' });
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [sourceText, setSourceText] = useState<string>('');
  const [translatedText, setTranslatedText] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const [history, setHistory] = useState<SessionHistoryEntry[]>(loadSessionHistory);

  const tRef = useRef(t);
  const sourceLangRef = useRef(sourceLang);
  const targetLangRef = useRef(targetLang);
  const turnDirectionRef = useRef(turnDirection);
  const listenModeRef = useRef(listenMode);
  const autoSpeakRef = useRef(autoSpeak);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const vadRafRef = useRef<number | null>(null);
  const vadAudioCtxRef = useRef<AudioContext | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const keepListeningRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const isTranslatingRef = useRef<boolean>(false);
  const webSpeechAccumulatedRef = useRef<string>('');
  const webSpeechCurrentFinalRef = useRef<string>('');
  const webSpeechCurrentInterimRef = useRef<string>('');

  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    sourceLangRef.current = sourceLang;
  }, [sourceLang]);

  useEffect(() => {
    targetLangRef.current = targetLang;
  }, [targetLang]);

  useEffect(() => {
    turnDirectionRef.current = turnDirection;
  }, [turnDirection]);

  useEffect(() => {
    listenModeRef.current = listenMode;
  }, [listenMode]);

  useEffect(() => {
    autoSpeakRef.current = autoSpeak;
  }, [autoSpeak]);

  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const hasWebSpeech =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const getTurnPair = useCallback((dir: TurnDirection = turnDirectionRef.current) => {
    const langA = normalizeBilingualCode(sourceLangRef.current);
    const langB = normalizeBilingualCode(targetLangRef.current);
    return dir === 'forward'
      ? { from: langA, to: langB }
      : { from: langB, to: langA };
  }, []);

  const clearSilenceTimers = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setSilenceCountdownMs(null);
  }, []);

  const cleanupVad = useCallback(() => {
    if (vadRafRef.current !== null) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (vadAudioCtxRef.current) {
      vadAudioCtxRef.current.close().catch(() => {});
      vadAudioCtxRef.current = null;
    }
    setSilenceCountdownMs(null);
  }, []);

  const stopAllCapture = useCallback(() => {
    keepListeningRef.current = false;
    clearSilenceTimers();
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }

    cleanupVad();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      try {
        mediaRecorderRef.current.ondataavailable = null;
        mediaRecorderRef.current.onstop = null;
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    webSpeechAccumulatedRef.current = '';
    webSpeechCurrentFinalRef.current = '';
    webSpeechCurrentInterimRef.current = '';
    setIsListening(false);
    setInterimTranscript('');
    setSilenceCountdownMs(null);
  }, [cleanupVad, clearSilenceTimers]);

  useEffect(() => {
    return () => {
      stopAllCapture();
      stopSpeaking();
      abortControllerRef.current?.abort();
    };
  }, [stopAllCapture]);

  const startMediaRecorderTurnRef = useRef<() => Promise<void>>(async () => {});
  const startWebSpeechTurnRef = useRef<(listenCode: string, targetCode: string) => boolean>(
    () => false
  );

  const scheduleNextAutoListen = useCallback(
    (delayMs = 200, flipTurn = false) => {
      if (!keepListeningRef.current || listenModeRef.current !== 'continuous') {
        keepListeningRef.current = false;
        setIsListening(false);
        return;
      }

      if (flipTurn) {
        const nextDir: TurnDirection =
          turnDirectionRef.current === 'forward' ? 'reverse' : 'forward';
        turnDirectionRef.current = nextDir;
        setTurnDirection(nextDir);
      }

      restartTimerRef.current = window.setTimeout(() => {
        if (!keepListeningRef.current || isSpeakingRef.current || isTranslatingRef.current) {
          return;
        }
        const pair = getTurnPair(turnDirectionRef.current);
        if (!hasWebSpeech || !startWebSpeechTurnRef.current(pair.from, pair.to)) {
          startMediaRecorderTurnRef.current();
        }
      }, delayMs);
    },
    [getTurnPair, hasWebSpeech]
  );

  const commitSpokenTextAndTranslate = useCallback(
    async (spokenRaw: string, fromLang: string, toLang: string) => {
      const spoken = spokenRaw.trim();
      clearSilenceTimers();
      webSpeechAccumulatedRef.current = '';
      webSpeechCurrentFinalRef.current = '';
      webSpeechCurrentInterimRef.current = '';
      setInterimTranscript('');

      if (!spoken) {
        scheduleNextAutoListen(240, false);
        return;
      }

      isTranslatingRef.current = true;
      setIsTranslating(true);
      setSourceText(spoken);
      setErrorMessage('');

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const result = await translateText(spoken, fromLang, toLang, controller.signal);
        if (controller.signal.aborted) return;

        isTranslatingRef.current = false;
        setIsTranslating(false);

        setLastTranslatedPair({ from: fromLang, to: toLang });
        setTranslatedText(result.translatedText);

        const entry: SessionHistoryEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          sourceLang: fromLang,
          targetLang: toLang,
          sourceText: spoken,
          translatedText: result.translatedText,
          timestamp: formatNowTime(),
        };
        setHistory((prev) => [entry, ...prev].slice(0, 40));

        if (autoSpeakRef.current) {
          const targetConfig = getBilingualLanguageByCode(toLang);
          await speakTranslatedText(
            result.translatedText,
            targetConfig.ttsCode,
            targetConfig.speechCode,
            {
              onStart: () => {
                isSpeakingRef.current = true;
                setIsSpeaking(true);
              },
              onEnd: () => {
                isSpeakingRef.current = false;
                setIsSpeaking(false);
                scheduleNextAutoListen(200, true);
              },
            }
          );
        } else {
          scheduleNextAutoListen(200, true);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        isTranslatingRef.current = false;
        setIsTranslating(false);
        setErrorMessage(
          err instanceof Error ? err.message : tRef.current.errTranslateVoice
        );
        scheduleNextAutoListen(600, false);
      }
    },
    [clearSilenceTimers, scheduleNextAutoListen]
  );

  // Fast browser Web Speech API with explicit language + 2s silence wait
  const startWebSpeechTurn = useCallback(
    (listenCode: string, targetCode: string): boolean => {
      const SpeechRec =
        window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) return false;

      clearSilenceTimers();
      if (restartTimerRef.current !== null) {
        window.clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }

      if (recognitionRef.current) {
        try {
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.abort();
        } catch {
          // Ignore
        }
        recognitionRef.current = null;
      }

      const rec = new SpeechRec();
      const listenConfig = getBilingualLanguageByCode(listenCode);
      rec.lang = listenConfig.speechCode;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      let fatalError = false;
      let flushedManually = false;

      const getCombinedBufferedSpeech = () =>
        [
          webSpeechAccumulatedRef.current,
          webSpeechCurrentFinalRef.current,
          webSpeechCurrentInterimRef.current,
        ]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

      const resetTwoSecondSilenceWait = () => {
        clearSilenceTimers();
        const startedWaitAt = Date.now();

        countdownIntervalRef.current = window.setInterval(() => {
          const remaining = Math.max(0, SILENCE_HOLD_MS - (Date.now() - startedWaitAt));
          setSilenceCountdownMs(remaining);
        }, 120);

        silenceTimerRef.current = window.setTimeout(() => {
          clearSilenceTimers();
          flushedManually = true;
          const combined = getCombinedBufferedSpeech();
          if (recognitionRef.current) {
            try {
              recognitionRef.current.onend = null;
              recognitionRef.current.stop();
            } catch {
              // Ignore
            }
            recognitionRef.current = null;
          }
          commitSpokenTextAndTranslate(combined, listenCode, targetCode);
        }, SILENCE_HOLD_MS);
      };

      rec.onresult = (event: SpeechRecognitionEvent) => {
        let interim = '';
        let finals = '';

        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const chunk = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finals += chunk + ' ';
          } else {
            interim += chunk;
          }
        }

        webSpeechCurrentFinalRef.current = finals.trim();
        webSpeechCurrentInterimRef.current = interim.trim();

        const combinedPreview = getCombinedBufferedSpeech();
        setInterimTranscript(combinedPreview);

        if (combinedPreview) {
          resetTwoSecondSilenceWait();
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          fatalError = true;
          clearSilenceTimers();
          keepListeningRef.current = false;
          setIsListening(false);
          setInterimTranscript('');
          setErrorMessage(tRef.current.errMicDenied);
          return;
        }
        if (event.error === 'network') {
          fatalError = true;
          clearSilenceTimers();
          keepListeningRef.current = false;
          setIsListening(false);
          setInterimTranscript('');
          setErrorMessage(tRef.current.errSpeechNetwork);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        if (fatalError || flushedManually) return;

        // Browser stopped recognition before 2s elapsed: preserve buffer & resume
        const chunkText = [
          webSpeechCurrentFinalRef.current,
          webSpeechCurrentInterimRef.current,
        ]
          .filter(Boolean)
          .join(' ')
          .trim();

        if (chunkText) {
          webSpeechAccumulatedRef.current = [
            webSpeechAccumulatedRef.current,
            chunkText,
          ]
            .filter(Boolean)
            .join(' ')
            .trim();
        }
        webSpeechCurrentFinalRef.current = '';
        webSpeechCurrentInterimRef.current = '';

        if (
          keepListeningRef.current &&
          !isSpeakingRef.current &&
          !isTranslatingRef.current
        ) {
          restartTimerRef.current = window.setTimeout(() => {
            if (
              keepListeningRef.current &&
              !isSpeakingRef.current &&
              !isTranslatingRef.current
            ) {
              const pair = getTurnPair(turnDirectionRef.current);
              startWebSpeechTurnRef.current(pair.from, pair.to);
            }
          }, 120);
        } else if (!keepListeningRef.current) {
          const finalCombined = getCombinedBufferedSpeech();
          if (finalCombined) {
            commitSpokenTextAndTranslate(finalCombined, listenCode, targetCode);
          } else {
            clearSilenceTimers();
            setIsListening(false);
          }
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
        setIsListening(true);
        setErrorMessage('');
        return true;
      } catch {
        recognitionRef.current = null;
        return false;
      }
    },
    [clearSilenceTimers, commitSpokenTextAndTranslate, getTurnPair]
  );

  // Fallback audio capture via MediaRecorder + 2s silence VAD with explicit source/target languages
  const startMediaRecorderTurn = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      const turnPair = getTurnPair(turnDirectionRef.current);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          vadAudioCtxRef.current = audioCtx;
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 1024;
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.fftSize);
          let hasDetectedSpeech = false;
          let lastSpeechAt = performance.now();
          const startedAt = performance.now();

          const checkLevel = () => {
            if (
              !mediaRecorderRef.current ||
              mediaRecorderRef.current.state !== 'recording'
            ) {
              return;
            }
            analyser.getByteTimeDomainData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              const v = (dataArray[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / dataArray.length);
            const now = performance.now();

            if (rms > 0.024) {
              hasDetectedSpeech = true;
              lastSpeechAt = now;
              setSilenceCountdownMs(null);
            } else if (hasDetectedSpeech) {
              const silentFor = now - lastSpeechAt;
              if (silentFor > 350) {
                setSilenceCountdownMs(Math.max(0, SILENCE_HOLD_MS - silentFor));
              }
              if (silentFor >= SILENCE_HOLD_MS && now - startedAt > 900) {
                setSilenceCountdownMs(null);
                try {
                  recorder.stop();
                } catch {
                  // Ignore
                }
                return;
              }
            }
            vadRafRef.current = requestAnimationFrame(checkLevel);
          };
          vadRafRef.current = requestAnimationFrame(checkLevel);
        }
      } catch {
        // VAD optional
      }

      recorder.onstop = async () => {
        cleanupVad();
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        if (!keepListeningRef.current || listenModeRef.current !== 'continuous') {
          setIsListening(false);
        }

        const blob = new Blob(chunks, {
          type: recorder.mimeType || mimeType || 'audio/webm',
        });
        if (blob.size < 1200) {
          scheduleNextAutoListen(240, false);
          return;
        }

        isTranslatingRef.current = true;
        setIsTranslating(true);
        setErrorMessage('');
        try {
          const result = await processVoiceTurn(
            blob,
            turnPair.from,
            turnPair.to,
            turnPair.from
          );
          isTranslatingRef.current = false;
          setIsTranslating(false);

          if (result.empty || !result.transcript || !result.translatedText) {
            if (keepListeningRef.current && listenModeRef.current === 'continuous') {
              scheduleNextAutoListen(240, false);
            } else {
              setIsListening(false);
              setErrorMessage(tRef.current.errUnclearAudio);
            }
            return;
          }

          setLastTranslatedPair({ from: turnPair.from, to: turnPair.to });
          setSourceText(result.transcript);
          setTranslatedText(result.translatedText);

          const entry: SessionHistoryEntry = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            sourceLang: turnPair.from,
            targetLang: turnPair.to,
            sourceText: result.transcript,
            translatedText: result.translatedText,
            timestamp: formatNowTime(),
          };
          setHistory((prev) => [entry, ...prev].slice(0, 40));

          if (autoSpeakRef.current) {
            const targetConfig = getBilingualLanguageByCode(turnPair.to);
            await speakTranslatedText(
              result.translatedText,
              targetConfig.ttsCode,
              targetConfig.speechCode,
              {
                onStart: () => {
                  isSpeakingRef.current = true;
                  setIsSpeaking(true);
                },
                onEnd: () => {
                  isSpeakingRef.current = false;
                  setIsSpeaking(false);
                  scheduleNextAutoListen(200, true);
                },
              }
            );
          } else {
            scheduleNextAutoListen(200, true);
          }
        } catch (err) {
          isTranslatingRef.current = false;
          setIsTranslating(false);
          setIsListening(false);
          keepListeningRef.current = false;
          setErrorMessage(
            err instanceof Error ? err.message : tRef.current.errProcessAudio
          );
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
      setErrorMessage('');
    } catch {
      keepListeningRef.current = false;
      setIsListening(false);
      setErrorMessage(tRef.current.errMicUnavailable);
    }
  }, [cleanupVad, getTurnPair, scheduleNextAutoListen]);

  useEffect(() => {
    startMediaRecorderTurnRef.current = startMediaRecorderTurn;
  }, [startMediaRecorderTurn]);

  useEffect(() => {
    startWebSpeechTurnRef.current = startWebSpeechTurn;
  }, [startWebSpeechTurn]);

  const handleFlushNow = () => {
    unlockTranslatorAudioPlayback();
    if (!isListening) return;

    const pair = getTurnPair(turnDirectionRef.current);
    if (recognitionRef.current) {
      clearSilenceTimers();
      const combined = [
        webSpeechAccumulatedRef.current,
        webSpeechCurrentFinalRef.current,
        webSpeechCurrentInterimRef.current,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();

      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;

      if (combined) {
        commitSpokenTextAndTranslate(combined, pair.from, pair.to);
      } else {
        stopAllCapture();
      }
      return;
    }

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      cleanupVad();
      mediaRecorderRef.current.stop();
    }
  };

  const handleToggleMic = () => {
    unlockTranslatorAudioPlayback();

    if (isListening) {
      keepListeningRef.current = false;
      handleFlushNow();
      return;
    }

    stopSpeaking();
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    setInterimTranscript('');
    setSilenceCountdownMs(null);
    webSpeechAccumulatedRef.current = '';
    webSpeechCurrentFinalRef.current = '';
    webSpeechCurrentInterimRef.current = '';

    keepListeningRef.current = listenMode === 'continuous';

    const pair = getTurnPair(turnDirectionRef.current);
    if (!hasWebSpeech || !startWebSpeechTurn(pair.from, pair.to)) {
      startMediaRecorderTurn();
    }
  };

  const handleSwitchActiveTurn = () => {
    unlockTranslatorAudioPlayback();
    const nextDir: TurnDirection =
      turnDirection === 'forward' ? 'reverse' : 'forward';
    turnDirectionRef.current = nextDir;
    setTurnDirection(nextDir);

    if (isListening) {
      const wasContinuous = listenMode === 'continuous';
      stopAllCapture();
      keepListeningRef.current = wasContinuous;
      const pair = getTurnPair(nextDir);
      window.setTimeout(() => {
        if (!hasWebSpeech || !startWebSpeechTurn(pair.from, pair.to)) {
          startMediaRecorderTurn();
        }
      }, 120);
    }
  };

  const handleSwapLanguages = () => {
    const nextSource = targetLang;
    const nextTarget = sourceLang;
    sourceLangRef.current = nextSource;
    targetLangRef.current = nextTarget;
    setSourceLang(nextSource);
    setTargetLang(nextTarget);

    if (isListening) {
      const wasContinuous = listenMode === 'continuous';
      stopAllCapture();
      keepListeningRef.current = wasContinuous;
      const pair =
        turnDirectionRef.current === 'forward'
          ? { from: nextSource, to: nextTarget }
          : { from: nextTarget, to: nextSource };
      window.setTimeout(() => {
        if (!hasWebSpeech || !startWebSpeechTurn(pair.from, pair.to)) {
          startMediaRecorderTurn();
        }
      }, 120);
    }
  };

  const handleReplayAudio = async (text: string, langCode: string) => {
    unlockTranslatorAudioPlayback();
    const langConfig = getBilingualLanguageByCode(langCode);
    await speakTranslatedText(text, langConfig.ttsCode, langConfig.speechCode, {
      onStart: () => {
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      },
      onEnd: () => {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
      },
    });
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockTranslatorAudioPlayback();
    const clean = manualText.trim();
    if (!clean) return;

    const pair = getTurnPair(turnDirection);
    setManualText('');
    setSourceText(clean);
    setErrorMessage('');
    setIsTranslating(true);

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await translateText(clean, pair.from, pair.to, controller.signal);
      if (controller.signal.aborted) return;

      setIsTranslating(false);
      setLastTranslatedPair(pair);
      setTranslatedText(result.translatedText);

      const entry: SessionHistoryEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sourceLang: pair.from,
        targetLang: pair.to,
        sourceText: clean,
        translatedText: result.translatedText,
        timestamp: formatNowTime(),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 40));

      if (autoSpeakRef.current) {
        const targetConfig = getBilingualLanguageByCode(pair.to);
        await speakTranslatedText(
          result.translatedText,
          targetConfig.ttsCode,
          targetConfig.speechCode,
          {
            onStart: () => {
              isSpeakingRef.current = true;
              setIsSpeaking(true);
            },
            onEnd: () => {
              isSpeakingRef.current = false;
              setIsSpeaking(false);
            },
          }
        );
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setIsTranslating(false);
      setErrorMessage(
        err instanceof Error ? err.message : tRef.current.errTranslateText
      );
    }
  };

  const handleCopyTranslation = async () => {
    if (!translatedText) return;
    try {
      await navigator.clipboard.writeText(translatedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      sessionStorage.removeItem(SESSION_HISTORY_KEY);
    } catch {
      // Ignore
    }
  };

  const activePair = getTurnPair(turnDirection);
  const sourceConfig = getBilingualLanguageByCode(sourceLang);
  const targetConfig = getBilingualLanguageByCode(targetLang);
  const activeFromConfig = getBilingualLanguageByCode(activePair.from);
  const activeToConfig = getBilingualLanguageByCode(activePair.to);
  const outputTargetConfig = getBilingualLanguageByCode(lastTranslatedPair.to);

  const silenceSecondsText =
    silenceCountdownMs !== null ? (silenceCountdownMs / 1000).toFixed(1) : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Left Column: Direct 2-Language Controls + Dual Translation Card + Voice Bar */}
      <section className="lg:col-span-7 space-y-4 min-w-0">
        {/* Language Selector Card */}
        <div className="bg-[#0E2242] rounded-2xl border border-[#1E3A63] p-3.5 sm:p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:gap-3">
            <LanguageDropdown
              id="source-language-select"
              label={t.lang1Label}
              value={sourceLang}
              onChange={(code) => {
                if (isListening) stopAllCapture();
                if (code === targetLang) {
                  setTargetLang(sourceLang);
                  targetLangRef.current = sourceLang;
                }
                setSourceLang(code);
                sourceLangRef.current = code;
                setTurnDirection('forward');
                turnDirectionRef.current = 'forward';
              }}
            />

            <button
              type="button"
              onClick={handleSwapLanguages}
              aria-label={t.swapAria}
              className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-[#E7C675] hover:bg-[#D4A853] hover:text-[#081428] hover:border-[#D4A853] active:scale-[0.96] transition-all"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <LanguageDropdown
              id="target-language-select"
              label={t.lang2Label}
              value={targetLang}
              onChange={(code) => {
                if (isListening) stopAllCapture();
                if (code === sourceLang) {
                  setSourceLang(targetLang);
                  sourceLangRef.current = targetLang;
                }
                setTargetLang(code);
                targetLangRef.current = code;
                setTurnDirection('forward');
                turnDirectionRef.current = 'forward';
              }}
            />
          </div>

          {/* Listening Mode & Quick Controls Row */}
          <div className="mt-3 pt-3 border-t border-[#1E3A63] flex flex-wrap items-center justify-between gap-2">
            <div
              role="group"
              aria-label={t.modeGroupAria}
              className="inline-flex items-center p-1 rounded-xl bg-[#071122] border border-[#1E3A63] max-w-full"
            >
              <button
                type="button"
                onClick={() => {
                  setListenMode('continuous');
                  if (isListening) keepListeningRef.current = true;
                }}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  listenMode === 'continuous'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.modeContinuous}
              </button>
              <button
                type="button"
                onClick={() => {
                  setListenMode('single');
                  keepListeningRef.current = false;
                }}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  listenMode === 'single'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.modeSingle}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) {
                    stopSpeaking();
                    isSpeakingRef.current = false;
                    setIsSpeaking(false);
                  }
                }}
                aria-pressed={autoSpeak}
                className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                  autoSpeak
                    ? 'text-[#E7C675] bg-[#D4A853]/15 border-[#D4A853]/35 hover:bg-[#D4A853]/25'
                    : 'text-slate-300 bg-[#132B52] border-[#254578] hover:text-white'
                }`}
              >
                {autoSpeak ? (
                  <Volume2 className="w-3.5 h-3.5 text-[#E7C675] shrink-0" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{autoSpeak ? t.soundOn : t.soundOff}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowTextInput((prev) => !prev)}
                aria-pressed={showTextInput}
                className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                  showTextInput
                    ? 'bg-[#D4A853] border-[#D4A853] text-[#081428]'
                    : 'text-slate-300 bg-[#132B52] border-[#254578] hover:text-white'
                }`}
              >
                <Keyboard className="w-3.5 h-3.5 shrink-0" />
                <span>{t.typeBtn}</span>
              </button>
            </div>
          </div>

          {/* Optional Quick Text Input */}
          {showTextInput && (
            <form
              onSubmit={handleManualSubmit}
              className="mt-3 pt-3 border-t border-[#1E3A63] flex items-center gap-2"
            >
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={`${t.typePlaceholderPrefix} ${activeFromConfig.labelId} → ${activeToConfig.labelId}...`}
                className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#254578] bg-[#132B52] px-3.5 py-2 text-sm text-white placeholder:text-slate-400 focus:bg-[#071122] focus:border-[#D4A853] focus:outline-none focus:ring-2 focus:ring-[#D4A853]/30"
              />
              <button
                type="submit"
                disabled={!manualText.trim() || isTranslating}
                aria-label={t.sendTextAria}
                className="min-h-[44px] min-w-[44px] px-4 rounded-xl bg-[#D4A853] text-[#081428] text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#E2BA6A] disabled:opacity-50 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/35 bg-red-500/15 px-4 py-3 text-xs sm:text-sm font-medium text-red-200"
          >
            {errorMessage}
          </div>
        )}

        {/* Primary Dual Translation Display Card */}
        <div className="bg-[#0E2242] rounded-2xl border border-[#1E3A63] overflow-hidden">
          {/* Source Speech Panel */}
          <div className="p-4 sm:p-5 border-b border-[#1E3A63]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
                <span className="font-semibold text-white truncate">
                  {isListening
                    ? `${t.listeningTurn} ${activeFromConfig.labelId} → ${activeToConfig.labelId}`
                    : `${activeFromConfig.labelId} / ${activeToConfig.labelId === targetConfig.labelId ? sourceConfig.labelId : targetConfig.labelId}`}
                </span>
                {!isListening && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">·</span>
                    <span className="truncate font-mono text-[11px] text-[#E7C675] font-semibold">
                      {activeFromConfig.shortCode} → {activeToConfig.shortCode}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isListening && !isSpeaking && (
                  <div
                    className="flex items-center gap-1.5 text-xs font-medium text-[#E7C675]"
                    aria-live="polite"
                  >
                    <span className="flex items-end gap-0.5 h-3.5">
                      <span
                        className="w-0.5 h-full bg-[#D4A853] rounded-full animate-wave-bar"
                        style={{ animationDelay: '0ms' }}
                      />
                      <span
                        className="w-0.5 h-full bg-[#D4A853] rounded-full animate-wave-bar"
                        style={{ animationDelay: '180ms' }}
                      />
                      <span
                        className="w-0.5 h-full bg-[#D4A853] rounded-full animate-wave-bar"
                        style={{ animationDelay: '340ms' }}
                      />
                    </span>
                    <span>
                      {silenceSecondsText !== null
                        ? `${t.pauseWaitingPrefix} ${silenceSecondsText}s`
                        : t.listeningStatus}
                    </span>
                  </div>
                )}

                {isListening ? (
                  <button
                    type="button"
                    onClick={handleFlushNow}
                    className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold text-[#081428] bg-[#D4A853] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap"
                  >
                    {t.translateNowBtn}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleSwitchActiveTurn}
                  disabled={isTranslating}
                  className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-semibold text-slate-200 bg-[#132B52] hover:bg-[#193768] border border-[#254578] transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {t.switchToPrefix} {activeToConfig.shortCode}
                </button>
              </div>
            </div>

            <div className="min-h-[60px] flex items-center">
              {interimTranscript ? (
                <p className="text-base sm:text-lg text-slate-200 leading-relaxed break-words">
                  {interimTranscript}
                </p>
              ) : sourceText ? (
                <p className="text-base sm:text-lg text-white font-medium leading-relaxed break-words">
                  {sourceText}
                </p>
              ) : (
                <p className="text-sm sm:text-base text-slate-400">
                  {isListening
                    ? `${t.speakPromptPrefix} ${activeFromConfig.labelId}...`
                    : t.tapMicStartDesc}
                </p>
              )}
            </div>
          </div>

          {/* Translated Output Panel (Deepest Royal Navy Contrast Zone) */}
          <div className="p-4 sm:p-5 bg-[#071122] text-white">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
                <span className="font-semibold text-[#E7C675] truncate">
                  {translatedText
                    ? `${t.toPrefix} ${outputTargetConfig.labelId}`
                    : t.resultHeading}
                </span>
                {translatedText && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{outputTargetConfig.nativeLabel}</span>
                  </>
                )}
                {isSpeaking && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#E7C675] font-medium whitespace-nowrap">
                      {t.playingVoice}
                    </span>
                  </>
                )}
              </div>

              {translatedText && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyTranslation}
                    aria-label={t.copyAria}
                    className="min-h-[40px] min-w-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-200 hover:bg-[#132B52] inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#E7C675]" />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{t.copyShort}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (isSpeaking) {
                        stopSpeaking();
                        isSpeakingRef.current = false;
                        setIsSpeaking(false);
                      } else {
                        handleReplayAudio(translatedText, lastTranslatedPair.to);
                      }
                    }}
                    aria-label={isSpeaking ? t.stopVoiceAria : t.playVoiceAria}
                    className="min-h-[40px] px-3 rounded-lg bg-[#D4A853] text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-[#E2BA6A] active:scale-[0.97] transition-all whitespace-nowrap"
                  >
                    {isSpeaking ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        <span>{t.stopShort}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{t.playShort}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="min-h-[84px] flex items-center">
              {isTranslating ? (
                <p className="text-base sm:text-lg text-[#E7C675] font-medium">
                  {t.translating}
                </p>
              ) : translatedText ? (
                <p className="text-lg sm:text-2xl font-semibold text-white leading-snug tracking-[0.01em] select-all break-words">
                  {translatedText}
                </p>
              ) : (
                <p className="text-sm sm:text-base text-slate-400">
                  {t.emptyOutputDesc}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Embedded Voice Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#0E2242] rounded-2xl border border-[#1E3A63] px-4 sm:px-5 py-3.5">
          <div className="text-xs text-slate-300 min-w-0">
            <span className="font-semibold text-white">
              {isListening
                ? isSpeaking
                  ? t.readingResult
                  : `${t.listeningSpeakNow} (${activeFromConfig.shortCode})`
                : t.readyTwoWay}
            </span>
            <span className="mx-1.5 text-slate-500" aria-hidden="true">
              ·
            </span>
            <span className="whitespace-nowrap text-slate-300">
              {sourceConfig.labelId} ⇄ {targetConfig.labelId}
            </span>
          </div>

          <button
            type="button"
            onClick={handleToggleMic}
            className={`w-full sm:w-auto min-h-[48px] px-6 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isListening
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-[#D4A853] text-[#081428] hover:bg-[#E2BA6A]'
            }`}
          >
            {isListening ? (
              <>
                <Square className="w-4 h-4 fill-current shrink-0" />
                <span>{t.stopSpeakingBtn}</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4 shrink-0" />
                <span>{t.startSpeakingBtn}</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Right Column: Ephemeral Session History */}
      <aside className="lg:col-span-5 bg-[#0E2242] rounded-2xl border border-[#1E3A63] overflow-hidden min-w-0">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#1E3A63] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white">
              {t.sessionHistoryTitle}
            </h2>
            {t.sessionHistorySubtitle && (
              <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                {t.sessionHistorySubtitle}
              </p>
            )}
          </div>

          {history.length > 0 && (
            <button
              type="button"
              onClick={handleClearHistory}
              className="min-h-[40px] px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:text-red-300 hover:bg-red-500/15 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.clearHistoryBtn}</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-slate-300">
              {t.emptyHistoryTitle}
            </p>
            {t.emptyHistoryDesc && (
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {t.emptyHistoryDesc}
              </p>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[#1E3A63] max-h-[380px] lg:max-h-[520px] overflow-y-auto">
            {history.map((item) => {
              const s = getBilingualLanguageByCode(item.sourceLang);
              const target = getBilingualLanguageByCode(item.targetLang);
              return (
                <li
                  key={item.id}
                  className="px-4 sm:px-5 py-3.5 hover:bg-[#132B52] transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="font-semibold text-[#E7C675]">
                          {s.shortCode} → {target.shortCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{item.timestamp}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300 leading-snug break-words">
                        {item.sourceText}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-white leading-snug break-words">
                        {item.translatedText}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleReplayAudio(item.translatedText, item.targetLang)
                      }
                      aria-label={`${t.replayAriaPrefix} ${item.translatedText}`}
                      className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl border border-[#254578] bg-[#132B52] text-[#E7C675] hover:border-[#D4A853] hover:bg-[#193768] active:scale-[0.95] transition-all"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
};
