import React, { useCallback } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  MessageSquare,
  Star,
  TrendingUp,
} from 'lucide-react';
import type {
  MealFeedbackAnalytics,
  MealFeedbackSubmission,
} from '../../services/mealClient';
import type { ReportExportPayload } from '../../utils/reportExporter';
import { ReportExportActions } from '../reports/ReportExportActions';

interface MealFeedbackChartsProps {
  analytics: MealFeedbackAnalytics | null;
  allCampaignAnalytics: MealFeedbackAnalytics[];
  submissions: MealFeedbackSubmission[];
  onSelectCampaign?: (campaignId: string) => void;
  selectedCampaignId?: string;
}

function formatDateTimeWita(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Makassar',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const MealFeedbackCharts: React.FC<MealFeedbackChartsProps> = ({
  analytics,
  allCampaignAnalytics,
  submissions,
  onSelectCampaign,
  selectedCampaignId,
}) => {
  const campaignSubs = analytics
    ? submissions.filter((s) => s.campaignId === analytics.campaignId)
    : [];

  const buildExportPayload = useCallback((): ReportExportPayload => {
    if (!analytics) {
      return {
        title: 'Laporan Feedback Kantin',
        fileBaseName: 'Feedback_Kantin',
        sheets: [
          {
            name: 'Feedback',
            columns: ['Info'],
            rows: [['Belum ada survei']],
          },
        ],
      };
    }

    const questionRows = analytics.questionStats.map((q, idx) => [
      idx + 1,
      q.prompt,
      q.type === 'rating'
        ? 'Rating'
        : q.type === 'yes_no'
          ? 'Ya/Tidak'
          : 'Komentar',
      q.responseCount,
      q.scorePoints !== null ? Number(q.scorePoints.toFixed(1)) : '-',
      q.type === 'rating' && q.averageRating !== null
        ? `${q.averageRating.toFixed(2)} / 5`
        : q.type === 'yes_no'
          ? `Ya: ${q.yesCount} / Tidak: ${q.noCount}`
          : `${q.textResponses.length} masukan`,
    ]);

    const starRows = ([5, 4, 3, 2, 1] as const).map((star) => {
      const count = analytics.ratingDistribution[star];
      const pct =
        analytics.totalRatingsCount > 0
          ? `${Math.round((count / analytics.totalRatingsCount) * 100)}%`
          : '0%';
      return [`${star} Bintang`, count, pct];
    });

    const respondentRows = campaignSubs.map((sub) => {
      const ratings = sub.answers
        .map((a) => a.ratingValue)
        .filter((v): v is number => typeof v === 'number');
      const avg =
        ratings.length > 0
          ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)
          : '-';
      return [
        formatDateTimeWita(sub.submittedAt),
        sub.userName,
        sub.department,
        avg === '-' ? '-' : `${avg} / 5`,
      ];
    });

    const commentsRows: (string | number)[][] = [];
    for (const q of analytics.questionStats) {
      for (const item of q.textResponses) {
        commentsRows.push([
          formatDateTimeWita(item.submittedAt),
          item.userName,
          item.department,
          q.prompt,
          item.text,
        ]);
      }
    }

    return {
      title: `Laporan Feedback Kantin: ${analytics.campaignTitle}`,
      subtitle: `Keputusan: ${analytics.decision.label}`,
      fileBaseName: `Feedback_Kantin_${analytics.campaignTitle}`,
      metaLines: [
        `Total Responden: ${analytics.totalResponses} orang`,
        `Skor Keseluruhan: ${analytics.overallScorePoints.toFixed(1)} / 100 (Rata-rata ${analytics.overallAvgRating.toFixed(2)} / 5)`,
        `Rekomendasi: ${analytics.decision.recommendation}`,
      ],
      summaryMetrics: [
        {
          label: 'Poin Keseluruhan',
          value: `${analytics.overallScorePoints.toFixed(1)} / 100`,
        },
        {
          label: 'Rata-rata Bintang',
          value: `${analytics.overallAvgRating.toFixed(2)} / 5`,
        },
        { label: 'Total Responden', value: `${analytics.totalResponses}` },
        { label: 'Keputusan', value: analytics.decision.label },
      ],
      sheets: [
        {
          name: 'Analisis Pertanyaan',
          columns: [
            'No',
            'Pertanyaan',
            'Tipe',
            'Jumlah Jawaban',
            'Poin (0-100)',
            'Ringkasan Nilai',
          ],
          rows: questionRows,
        },
        {
          name: 'Distribusi Bintang',
          columns: ['Bintang', 'Jumlah', 'Persentase'],
          rows: starRows,
        },
        {
          name: 'Daftar Responden',
          columns: [
            'Waktu Isi (WITA)',
            'Nama Karyawan',
            'Departemen',
            'Rata-rata Nilai',
          ],
          rows: respondentRows,
        },
        ...(commentsRows.length > 0
          ? [
              {
                name: 'Masukan Karyawan',
                columns: [
                  'Waktu (WITA)',
                  'Nama',
                  'Departemen',
                  'Pertanyaan',
                  'Masukan',
                ],
                rows: commentsRows,
              },
            ]
          : []),
      ],
    };
  }, [analytics, campaignSubs]);

  if (!analytics) {
    return (
      <div className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-6 text-center space-y-2">
        <BarChart3 className="w-8 h-8 text-[#E7C675] mx-auto" />
        <p className="text-sm font-semibold text-white">
          Belum Ada Periode Survei Feedback Kantin
        </p>
        <p className="text-xs text-slate-300 max-w-md mx-auto">
          Buat pertanyaan di menu Pengaturan lalu klik Deploy Survei Feedback agar poin penilaian dan grafik analisis kantin tampil di sini.
        </p>
      </div>
    );
  }

  const decisionPalette =
    analytics.decision.code === 'retain'
      ? {
          box: 'border-emerald-400/40 bg-emerald-500/10 print:bg-emerald-50 print:border-emerald-400',
          title: 'text-emerald-300 print:text-emerald-800',
          icon: CheckCircle2,
        }
      : analytics.decision.code === 'improve'
        ? {
            box: 'border-amber-400/40 bg-amber-500/10 print:bg-amber-50 print:border-amber-400',
            title: 'text-amber-300 print:text-amber-800',
            icon: TrendingUp,
          }
        : analytics.decision.code === 'replace'
          ? {
              box: 'border-red-400/40 bg-red-500/10 print:bg-red-50 print:border-red-400',
              title: 'text-red-300 print:text-red-800',
              icon: AlertTriangle,
            }
          : {
              box: 'border-[#254578] bg-[#132B52] print:bg-slate-50 print:border-slate-300',
              title: 'text-slate-200 print:text-slate-800',
              icon: BarChart3,
            };

  const DecisionIcon = decisionPalette.icon;
  const maxDistCount = Math.max(
    1,
    analytics.ratingDistribution[1],
    analytics.ratingDistribution[2],
    analytics.ratingDistribution[3],
    analytics.ratingDistribution[4],
    analytics.ratingDistribution[5]
  );

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="print:hidden bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="space-y-1">
            <label
              htmlFor="meal-fb-campaign-select"
              className="block text-[11px] font-semibold text-slate-300"
            >
              Pilih Periode Deploy Survei
            </label>
            <select
              id="meal-fb-campaign-select"
              value={selectedCampaignId || analytics.campaignId}
              onChange={(e) => onSelectCampaign?.(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#254578] bg-[#071122] text-xs sm:text-sm text-white focus:outline-none focus:border-[#D4A853]"
            >
              {allCampaignAnalytics.map((c) => (
                <option key={c.campaignId} value={c.campaignId}>
                  {c.campaignTitle} ({c.totalResponses} responden · {c.overallScorePoints} poin)
                </option>
              ))}
            </select>
          </div>
        </div>

        <ReportExportActions buildExportPayload={buildExportPayload} />
      </div>

      {/* Printable Report Sheet */}
      <div className="bg-[#0E2242] print:bg-white border border-[#1E3A63] print:border-slate-300 rounded-2xl p-4 sm:p-6 space-y-5 print:text-slate-900">
        <div className="border-b border-[#1E3A63] print:border-slate-300 pb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#E7C675] print:text-slate-700">
              Aston Inn Mataram · Evaluasi Kantin Karyawan
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white print:text-slate-900 mt-0.5">
              {analytics.campaignTitle}
            </h2>
            <p className="text-xs text-slate-300 print:text-slate-600 mt-0.5">
              Total Responden: <strong className="tabular-nums">{analytics.totalResponses}</strong> orang
              <span aria-hidden="true"> · </span>
              Total Penilaian Rating: <strong className="tabular-nums">{analytics.totalRatingsCount}</strong>
            </p>
          </div>
        </div>

        {/* Decision & Score Summary Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-[#254578] print:border-slate-300 bg-[#132B52] print:bg-slate-50 p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-300 print:text-slate-600">
                Poin Penilaian Keseluruhan
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-[#E7C675] print:text-slate-900 tabular-nums mt-1">
                {analytics.overallScorePoints.toFixed(1)}
                <span className="text-sm font-normal text-slate-300 print:text-slate-600 ml-1">
                  / 100
                </span>
              </p>
              <p className="text-xs text-slate-300 print:text-slate-600 tabular-nums mt-1 flex items-center gap-1">
                <Star className="w-3.5 h-3.5 text-[#D4A853] fill-[#D4A853]" />
                <span>Rata-rata {analytics.overallAvgRating.toFixed(2)} / 5.00</span>
              </p>
            </div>
            <Award className="w-10 h-10 text-[#D4A853] shrink-0" aria-hidden="true" />
          </div>

          <div
            className={`lg:col-span-2 rounded-xl border p-4 space-y-1.5 ${decisionPalette.box}`}
          >
            <div className="flex items-center gap-2">
              <DecisionIcon className={`w-5 h-5 shrink-0 ${decisionPalette.title}`} />
              <h3 className={`text-sm sm:text-base font-bold ${decisionPalette.title}`}>
                Keputusan Rekomendasi: {analytics.decision.label}
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-200 print:text-slate-700 leading-relaxed">
              {analytics.decision.recommendation}
            </p>
            <p className="text-[11px] text-slate-400 print:text-slate-600 pt-1">
              Standar Poin: &ge; 80 Dipertahankan · 60–79 Kualitas Makanan Harus Ditingkatkan · &lt; 60 Sebaiknya Kantin Diganti
            </p>
          </div>
        </div>

        {/* Two Charts Side-by-Side: Per Question Score Bar Chart + Rating Star Distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Chart 1: Per-question score points */}
          <div className="rounded-xl border border-[#254578] print:border-slate-300 bg-[#0B1B36] print:bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-white print:text-slate-900">
              Grafik Poin per Pertanyaan (Skala 0–100)
            </h3>

            {analytics.questionStats.filter((q) => q.scorePoints !== null).length === 0 ? (
              <p className="text-xs text-slate-400 print:text-slate-600 py-6 text-center">
                Belum ada pertanyaan bertipe Rating / Ya-Tidak yang terjawab.
              </p>
            ) : (
              <div className="space-y-3">
                {analytics.questionStats
                  .filter((q) => q.scorePoints !== null)
                  .map((q) => {
                    const pts = q.scorePoints ?? 0;
                    const barColor =
                      pts >= 80
                        ? 'bg-emerald-500'
                        : pts >= 60
                          ? 'bg-amber-500'
                          : 'bg-red-500';
                    return (
                      <div key={q.questionId} className="space-y-1">
                        <div className="flex items-start justify-between gap-2 text-xs">
                          <span className="text-slate-200 print:text-slate-800 font-medium leading-snug">
                            {q.prompt}
                          </span>
                          <span className="tabular-nums font-bold text-[#E7C675] print:text-slate-900 whitespace-nowrap shrink-0">
                            {pts.toFixed(1)} poin
                          </span>
                        </div>
                        <div className="w-full h-3 rounded-md bg-[#132B52] print:bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full ${barColor} transition-all`}
                            style={{ width: `${Math.max(4, Math.min(100, pts))}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 print:text-slate-600 tabular-nums">
                          <span>
                            {q.type === 'rating' && q.averageRating !== null
                              ? `Rata-rata ${q.averageRating.toFixed(2)} / 5`
                              : `Ya: ${q.yesCount} · Tidak: ${q.noCount}`}
                          </span>
                          <span>{q.responseCount} jawaban</span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          {/* Chart 2: 1-5 Star Distribution */}
          <div className="rounded-xl border border-[#254578] print:border-slate-300 bg-[#0B1B36] print:bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-white print:text-slate-900">
              Grafik Distribusi Nilai Bintang (1–5)
            </h3>
            <div className="space-y-2.5 pt-1">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const count = analytics.ratingDistribution[star];
                const pct =
                  analytics.totalRatingsCount > 0
                    ? Math.round((count / analytics.totalRatingsCount) * 100)
                    : 0;
                const widthPct = Math.round((count / maxDistCount) * 100);
                const colorClass =
                  star >= 4
                    ? 'bg-emerald-500'
                    : star === 3
                      ? 'bg-amber-500'
                      : 'bg-red-500';
                return (
                  <div key={star} className="grid grid-cols-[56px_1fr_72px] items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-200 print:text-slate-800 tabular-nums inline-flex items-center gap-1">
                      <span>{star}</span>
                      <Star className="w-3.5 h-3.5 text-[#D4A853] fill-[#D4A853]" />
                    </span>
                    <div className="h-3.5 rounded-md bg-[#132B52] print:bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full ${colorClass}`}
                        style={{ width: `${count > 0 ? Math.max(4, widthPct) : 0}%` }}
                      />
                    </div>
                    <span className="text-right tabular-nums text-slate-300 print:text-slate-700">
                      {count} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>

            {allCampaignAnalytics.length > 1 && (
              <div className="pt-3 border-t border-[#1E3A63] print:border-slate-200 space-y-2">
                <p className="text-xs font-semibold text-slate-300 print:text-slate-700">
                  Perbandingan Poin Antar Periode Deploy
                </p>
                <div className="space-y-1.5">
                  {allCampaignAnalytics.slice(0, 5).map((cmp) => (
                    <div
                      key={cmp.campaignId}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <span className="text-slate-300 print:text-slate-700 truncate">
                        {cmp.campaignTitle}
                      </span>
                      <span className="tabular-nums font-semibold text-[#E7C675] print:text-slate-900 whitespace-nowrap shrink-0">
                        {cmp.overallScorePoints.toFixed(1)} poin ({cmp.totalResponses} resp)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Text Suggestions & Comments */}
        {analytics.questionStats.some((q) => q.textResponses.length > 0) && (
          <div className="rounded-xl border border-[#254578] print:border-slate-300 bg-[#0B1B36] print:bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-white print:text-slate-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#E7C675]" />
              <span>Catatan &amp; Masukan Karyawan</span>
            </h3>
            <div className="space-y-3">
              {analytics.questionStats
                .filter((q) => q.textResponses.length > 0)
                .map((q) => (
                  <div key={q.questionId} className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#E7C675] print:text-slate-800">
                      {q.prompt}
                    </p>
                    <ul className="space-y-1.5">
                      {q.textResponses.map((item, idx) => (
                        <li
                          key={`${q.questionId}-${idx}`}
                          className="text-xs text-slate-200 print:text-slate-800 bg-[#132B52] print:bg-slate-50 border border-[#1E3A63] print:border-slate-200 rounded-lg px-3 py-2"
                        >
                          <p>{item.text}</p>
                          <p className="text-[11px] text-slate-400 print:text-slate-600 mt-1">
                            {item.userName} · {item.department} ·{' '}
                            <span className="tabular-nums">
                              {formatDateTimeWita(item.submittedAt)} WITA
                            </span>
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Respondent Summary Table */}
        <div className="overflow-x-auto print:overflow-visible">
          <h3 className="text-sm font-bold text-white print:text-slate-900 mb-2">
            Daftar Responden ({campaignSubs.length})
          </h3>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#071122] print:bg-slate-100 text-slate-300 print:text-slate-800 border-b border-[#1E3A63] print:border-slate-300">
                <th className="py-2.5 px-3 font-semibold">Waktu Isi (WITA)</th>
                <th className="py-2.5 px-3 font-semibold">Nama Karyawan</th>
                <th className="py-2.5 px-3 font-semibold">Departemen</th>
                <th className="py-2.5 px-3 font-semibold text-right">Rata-rata Nilai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E3A63] print:divide-slate-200">
              {campaignSubs.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="py-5 px-3 text-center text-slate-400 print:text-slate-500"
                  >
                    Belum ada karyawan yang mengirim feedback pada periode ini.
                  </td>
                </tr>
              ) : (
                campaignSubs.map((sub) => {
                  const ratings = sub.answers
                    .map((a) => a.ratingValue)
                    .filter((v): v is number => typeof v === 'number');
                  const avg =
                    ratings.length > 0
                      ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)
                      : '-';
                  return (
                    <tr key={sub.id}>
                      <td className="py-2 px-3 tabular-nums whitespace-nowrap text-slate-200 print:text-slate-900">
                        {formatDateTimeWita(sub.submittedAt)}
                      </td>
                      <td className="py-2 px-3 font-medium text-white print:text-slate-900">
                        {sub.userName}
                      </td>
                      <td className="py-2 px-3 text-slate-300 print:text-slate-700">
                        {sub.department}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#E7C675] print:text-slate-900">
                        {avg === '-' ? '-' : `${avg} / 5`}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
