import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Search,
  Star,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { HistoryItem } from '../types';
import { playBase64Wav, unlockAudioPlayback } from '../utils/audioPlayer';

interface HistoryViewProps {
  items: HistoryItem[];
  audioCache: Record<string, { base64: string; mimeType: string }>;
  onToggleFavorite: (id: string) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
  onOpenInTranslator: (item: HistoryItem) => void;
}

type FilterMode = 'all' | 'favorite' | 'voice' | 'text';

export const HistoryView: React.FC<HistoryViewProps> = ({
  items,
  audioCache,
  onToggleFavorite,
  onDeleteItem,
  onClearAll,
  onOpenInTranslator,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'favorite' && !item.isFavorite) return false;
      if (filter === 'voice' && item.inputMode !== 'voice') return false;
      if (filter === 'text' && item.inputMode !== 'text') return false;
      if (!q) return true;
      return (
        item.sourceText.toLowerCase().includes(q) ||
        item.translatedText.toLowerCase().includes(q) ||
        item.detectedLanguage.toLowerCase().includes(q) ||
        item.targetLanguageName.toLowerCase().includes(q)
      );
    });
  }, [items, filter, search]);

  const handlePlay = async (item: HistoryItem) => {
    setPlayError(null);
    unlockAudioPlayback();
    setPlayingId(item.id);

    const cached = audioCache[item.id];
    if (cached?.base64) {
      await playBase64Wav(cached.base64, cached.mimeType || 'audio/wav', {
        onEnded: () => setPlayingId(null),
        onError: (msg) => {
          setPlayingId(null);
          setPlayError(msg);
        },
      });
      return;
    }

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: item.translatedText,
          targetLanguageName: item.targetLanguageName,
          voiceName: item.voiceUsed || 'Charon',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memutar ulang suara.');
      }
      await playBase64Wav(data.audioBase64, data.audioMimeType || 'audio/wav', {
        onEnded: () => setPlayingId(null),
        onError: (msg) => {
          setPlayingId(null);
          setPlayError(msg);
        },
      });
    } catch (err) {
      setPlayingId(null);
      setPlayError(
        err instanceof Error ? err.message : 'Gagal memutar ulang suara.'
      );
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  const handleExportCsv = () => {
    if (items.length === 0) return;
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const header = [
      'Waktu',
      'Mode',
      'Bahasa Asal',
      'Bahasa Tujuan',
      'Teks Asli',
      'Hasil Terjemahan',
      'Favorit',
    ].join(',');
    const rows = items.map((it) =>
      [
        escapeCsv(new Date(it.createdAt).toLocaleString('id-ID')),
        escapeCsv(it.inputMode === 'voice' ? 'Suara' : 'Teks'),
        escapeCsv(it.detectedLanguage),
        escapeCsv(it.targetLanguageName),
        escapeCsv(it.sourceText),
        escapeCsv(it.translatedText),
        escapeCsv(it.isFavorite ? 'Ya' : 'Tidak'),
      ].join(',')
    );
    const csvContent = '\uFEFF' + [header, ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `histori-percakapan-aston-inn-mataram.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Histori Percakapan
            </h2>
            <p className="text-xs text-slate-400">
              {items.length} percakapan
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={items.length === 0}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-100 hover:bg-[#193768] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-[#E7C675]" aria-hidden="true" />
              <span>Unduh CSV</span>
            </button>

            {items.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-red-400/35 bg-red-500/15 text-xs font-medium text-red-200 hover:bg-red-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Hapus Semua</span>
              </button>
            )}

            {confirmClear && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-red-600 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  Ya, Hapus Semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-200 hover:bg-[#193768] whitespace-nowrap shrink-0"
                >
                  Batal
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kata, kalimat, atau bahasa..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:bg-[#071122] focus:border-[#D4A853] focus:ring-2 focus:ring-[#D4A853]/30"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#071122] border border-[#1E3A63] rounded-xl self-start sm:self-auto overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'favorite', label: 'Favorit' },
                { id: 'voice', label: 'Suara' },
                { id: 'text', label: 'Teks' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  filter === tab.id
                    ? 'bg-[#D4A853] text-[#081428] font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {playError && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/35 bg-red-500/15 px-4 py-2.5 text-xs font-medium text-red-200"
          >
            {playError}
          </div>
        )}
      </div>

      {filteredItems.length === 0 ? (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl px-6 py-12 text-center space-y-2">
          <p className="font-display text-base font-semibold text-white">
            {items.length === 0
              ? 'Belum ada histori percakapan'
              : 'Tidak ada hasil yang cocok'}
          </p>
        </div>
      ) : (
        <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl divide-y divide-[#1E3A63] overflow-hidden">
          {filteredItems.map((item) => {
            const formattedDate = new Date(item.createdAt).toLocaleString('id-ID', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            });

            return (
              <article
                key={item.id}
                className="p-5 sm:p-6 hover:bg-[#132B52]/60 transition-colors space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2">
                    <span className="tabular-nums">{formattedDate}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.inputMode === 'voice' ? 'Suara' : 'Teks'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-[#E7C675]">
                      {item.detectedLanguage} → {item.targetLanguageName}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(item.id)}
                      aria-label={
                        item.isFavorite
                          ? 'Hapus dari favorit'
                          : 'Tandai sebagai favorit'
                      }
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-[#E7C675] hover:bg-[#132B52] transition-colors"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          item.isFavorite
                            ? 'fill-[#D4A853] text-[#D4A853]'
                            : ''
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      aria-label="Hapus entri ini"
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-300 hover:bg-red-500/20 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-400">Asli</p>
                    <p className="mt-1 text-sm text-slate-200 leading-relaxed">
                      {item.sourceText}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#E7C675] font-medium">
                      Terjemahan
                    </p>
                    <p className="mt-1 text-base font-medium text-white leading-relaxed">
                      {item.translatedText}
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePlay(item)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#D4A853] text-xs font-bold text-[#081428] hover:bg-[#E2BA6A] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Volume2
                      className={`w-4 h-4 ${
                        playingId === item.id
                          ? 'animate-pulse'
                          : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {playingId === item.id
                        ? 'Memutar...'
                        : 'Putar Suara Pria'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, item.translatedText)}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] text-xs font-medium text-slate-100 hover:bg-[#193768] transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check
                          className="w-4 h-4 text-emerald-300"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-300">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-[#E7C675]" aria-hidden="true" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenInTranslator(item)}
                    className="inline-flex items-center min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-[#132B52] transition-colors whitespace-nowrap shrink-0"
                  >
                    Tampilkan di Layar Utama
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
