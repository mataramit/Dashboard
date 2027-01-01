import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Printer,
  TableProperties,
} from 'lucide-react';
import {
  downloadReportAsExcel,
  downloadReportAsPdf,
  exportReportToGoogleSheet,
  printReportDocument,
  type ExportedGoogleSheetResult,
  type ReportExportPayload,
} from '../../utils/reportExporter';
import { useAppLocale } from '../../i18n/LocaleContext';

interface ReportExportActionsProps {
  buildExportPayload: () => ReportExportPayload;
  onPrint?: () => void;
  printLabel?: string;
  printJobTitle?: string;
  disabled?: boolean;
  disabledReason?: string;
}

export const ReportExportActions: React.FC<ReportExportActionsProps> = ({
  buildExportPayload,
  onPrint,
  printLabel,
  printJobTitle = 'Aston Inn Mataram Report',
  disabled = false,
  disabledReason,
}) => {
  const { t } = useAppLocale();
  const resolvedPrintLabel = printLabel ?? t('Cetak', 'Print');
  const [busyAction, setBusyAction] = useState<'pdf' | 'excel' | 'gsheet' | null>(
    null
  );
  const [gsheetResult, setGsheetResult] =
    useState<ExportedGoogleSheetResult | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleDownloadPdf = async () => {
    if (disabled || busyAction) return;
    setBusyAction('pdf');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = buildExportPayload();
      const result = await downloadReportAsPdf(payload);
      setExportNotice(
        result.method === 'native'
          ? t(
              `PDF tersimpan di Downloads/AstonInnMataram/${result.fileName}`,
              `PDF saved to Downloads/AstonInnMataram/${result.fileName}`
            )
          : t(
              `PDF berhasil diunduh: ${result.fileName}`,
              `PDF downloaded: ${result.fileName}`
            )
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : t('Gagal membuat file PDF.', 'Failed to generate PDF file.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadExcel = async () => {
    if (disabled || busyAction) return;
    setBusyAction('excel');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = buildExportPayload();
      const result = await downloadReportAsExcel(payload);
      setExportNotice(
        result.method === 'native'
          ? t(
              `Excel tersimpan di Downloads/AstonInnMataram/${result.fileName}`,
              `Excel saved to Downloads/AstonInnMataram/${result.fileName}`
            )
          : t(
              `Excel berhasil diunduh: ${result.fileName}`,
              `Excel downloaded: ${result.fileName}`
            )
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : t('Gagal membuat file Excel.', 'Failed to generate Excel file.')
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportGsheet = async () => {
    if (disabled || busyAction) return;
    setBusyAction('gsheet');
    setExportError(null);
    setExportNotice(null);
    try {
      const payload = buildExportPayload();
      const result = await exportReportToGoogleSheet(payload);
      setGsheetResult(result);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : t(
              'Gagal mengekspor ke Google Sheet.',
              'Failed to export to Google Sheet.'
            )
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = () => {
    if (disabled) return;
    setExportError(null);
    setExportNotice(null);
    if (onPrint) {
      onPrint();
      return;
    }
    const res = printReportDocument(printJobTitle);
    if (!res.ok) {
      setExportError(
        res.message || t('Gagal membuka dialog print.', 'Failed to open print dialog.')
      );
    }
  };

  const allDisabled = disabled || Boolean(busyAction);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleDownloadPdf()}
          disabled={allDisabled}
          title={disabled ? disabledReason : undefined}
          className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {busyAction === 'pdf' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-300" />
          ) : (
            <FileDown className="w-3.5 h-3.5 text-rose-300" />
          )}
          <span>
            {busyAction === 'pdf'
              ? t('Menyiapkan PDF...', 'Preparing PDF...')
              : t('Unduh PDF', 'Download PDF')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleDownloadExcel()}
          disabled={allDisabled}
          title={disabled ? disabledReason : undefined}
          className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {busyAction === 'excel' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
          ) : (
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
          )}
          <span>
            {busyAction === 'excel'
              ? t('Menyiapkan Excel...', 'Preparing Excel...')
              : t('Unduh Excel', 'Download Excel')}
          </span>
        </button>

        <button
          type="button"
          onClick={() => void handleExportGsheet()}
          disabled={allDisabled}
          title={disabled ? disabledReason : undefined}
          className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#254578] bg-[#132B52] hover:bg-[#193768] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          {busyAction === 'gsheet' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-300" />
          ) : (
            <TableProperties className="w-3.5 h-3.5 text-sky-300" />
          )}
          <span>
            {busyAction === 'gsheet'
              ? t('Mengekspor...', 'Exporting...')
              : t('Ekspor ke GSheet', 'Export to GSheet')}
          </span>
        </button>

        <button
          type="button"
          onClick={handlePrint}
          disabled={disabled}
          title={disabled ? disabledReason : undefined}
          className="min-h-[38px] px-4 py-2 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-45 disabled:cursor-not-allowed text-[#081428] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{resolvedPrintLabel}</span>
        </button>
      </div>

      {disabled && disabledReason && (
        <p className="text-[11px] text-amber-300 font-medium">
          {disabledReason}
        </p>
      )}

      {exportNotice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            <span className="break-all">{exportNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            className="text-emerald-200/80 hover:text-white font-semibold shrink-0 cursor-pointer"
          >
            {t('Tutup', 'Close')}
          </button>
        </div>
      )}

      {gsheetResult && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100 flex flex-wrap items-center justify-between gap-2">
          <span className="truncate">
            {t('Google Sheet berhasil dibuat:', 'Google Sheet created:')}{' '}
            <strong>{gsheetResult.name}</strong>
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={gsheetResult.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#E7C675] hover:underline font-bold inline-flex items-center gap-1"
            >
              <span>{t('Buka Google Sheet', 'Open Google Sheet')}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => setGsheetResult(null)}
              className="text-emerald-200/80 hover:text-white cursor-pointer"
            >
              {t('Tutup', 'Close')}
            </button>
          </div>
        </div>
      )}

      {exportError && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-xs text-red-200 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-300 shrink-0" />
            <span>{exportError}</span>
          </span>
          <button
            type="button"
            onClick={() => setExportError(null)}
            className="text-red-200 hover:text-white font-semibold shrink-0 cursor-pointer"
          >
            {t('Tutup', 'Close')}
          </button>
        </div>
      )}
    </div>
  );
};
