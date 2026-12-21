import type { jsPDF as JsPdfType } from 'jspdf';
import type { RowInput, UserOptions } from 'jspdf-autotable';
import {
  connectGoogleDriveWithPopup,
  getInMemoryDriveAccessToken,
} from '../services/authClient';
import { GoogleDriveAuthExpiredError } from '../services/googleDriveSignageService';

export interface ReportSheetTab {
  name: string;
  columns: string[];
  rows: (string | number)[][];
}

export interface ReportSummaryMetric {
  label: string;
  value: string;
}

export type AutoTableFn = (doc: JsPdfType, options: UserOptions) => void;

export interface ReportExportPayload {
  title: string;
  subtitle?: string;
  fileBaseName: string;
  metaLines?: string[];
  summaryMetrics?: ReportSummaryMetric[];
  sheets: ReportSheetTab[];
  pdfOrientation?: 'portrait' | 'landscape';
  buildCustomPdf?: (doc: JsPdfType, autoTable: AutoTableFn) => void | Promise<void>;
}

export interface ExportedGoogleSheetResult {
  id: string;
  name: string;
  webViewLink: string;
}

export interface ReportFileSaveResult {
  method: 'native' | 'browser';
  fileName: string;
}

function getNativeBridge():
  | {
      saveBase64File?: (
        base64Data: string,
        fileName: string,
        mimeType: string
      ) => boolean;
      printPage?: (jobName: string) => boolean;
    }
  | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window as unknown as {
      AstonAndroidWifi?: {
        saveBase64File?: (
          base64Data: string,
          fileName: string,
          mimeType: string
        ) => boolean;
        printPage?: (jobName: string) => boolean;
      };
    }
  ).AstonAndroidWifi;
}

function isAstonAndroidApkRuntime(): boolean {
  if (typeof navigator !== 'undefined' && /AstonMobileAPK/i.test(navigator.userAgent)) {
    return true;
  }
  return Boolean(getNativeBridge());
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function saveReportBytes(
  rawBytes: ArrayBuffer | Uint8Array,
  fileName: string,
  mimeType: string
): ReportFileSaveResult {
  const bytes =
    rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
  const bridge = getNativeBridge();

  if (typeof bridge?.saveBase64File === 'function') {
    const ok = bridge.saveBase64File(bytesToBase64(bytes), fileName, mimeType);
    if (!ok) {
      throw new Error(
        `Gagal menyimpan ${fileName} di perangkat Android. Periksa izin penyimpanan lalu coba lagi.`
      );
    }
    return { method: 'native', fileName };
  }

  if (isAstonAndroidApkRuntime()) {
    throw new Error(
      'Versi aplikasi APK ini belum mendukung unduh file langsung. Silakan perbarui APK terbaru atau buka dashboard melalui browser Chrome.'
    );
  }

  const copied = new Uint8Array(bytes.byteLength);
  copied.set(bytes);
  const blob = new Blob([copied], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Delay revoking so mobile/embedded browsers finish reading the Blob stream
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
  return { method: 'browser', fileName };
}

export function printReportDocument(jobTitle = 'Aston Inn Mataram Report'): {
  ok: boolean;
  message?: string;
} {
  const bridge = getNativeBridge();
  if (typeof bridge?.printPage === 'function') {
    const ok = bridge.printPage(jobTitle);
    if (!ok) {
      return {
        ok: false,
        message: 'Gagal membuka dialog print di perangkat Android.',
      };
    }
    return { ok: true };
  }

  if (isAstonAndroidApkRuntime()) {
    return {
      ok: false,
      message:
        'Versi aplikasi APK ini belum mendukung fitur Print langsung. Silakan perbarui APK terbaru atau buka dashboard melalui browser Chrome.',
    };
  }

  window.print();
  return { ok: true };
}

/**
 * Normalizes characters that built-in PDF Helvetica (WinAnsi) cannot render cleanly.
 */
export function sanitizePdfText(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/✓/g, 'v')
    .replace(/✔/g, 'v')
    .replace(/✗/g, 'x')
    .replace(/✕/g, 'x')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/·/g, ' | ')
    .replace(/★/g, '*')
    .replace(/[^\x09\x0A\x0D\x20-\xFF]/g, '');
}

function sanitizeSheetName(name: string, index: number): string {
  const clean = name.replace(/[\\/*?:[\]]/g, '-').trim();
  if (!clean) return `Sheet${index + 1}`;
  return clean.slice(0, 31);
}

function sanitizeFileName(name: string): string {
  return (
    name
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'Aston_Inn_Mataram_Report'
  );
}

async function buildWorkbookFromPayload(payload: ReportExportPayload) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  payload.sheets.forEach((sheet, idx) => {
    let sheetName = sanitizeSheetName(sheet.name, idx);
    while (usedNames.has(sheetName)) {
      sheetName = `${sheetName.slice(0, 27)}_${idx + 1}`;
    }
    usedNames.add(sheetName);

    const aoa: (string | number)[][] = [];
    if (idx === 0) {
      aoa.push([payload.title]);
      if (payload.subtitle) aoa.push([payload.subtitle]);
      if (payload.metaLines?.length) {
        payload.metaLines.forEach((line) => aoa.push([line]));
      }
      if (payload.summaryMetrics?.length) {
        aoa.push([]);
        aoa.push(payload.summaryMetrics.map((m) => m.label));
        aoa.push(payload.summaryMetrics.map((m) => m.value));
      }
      aoa.push([]);
    }

    aoa.push(sheet.columns);
    for (const row of sheet.rows) {
      aoa.push(row.map((cell) => (cell === null || cell === undefined ? '' : cell)));
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const colWidths = sheet.columns.map((col, colIdx) => {
      let maxLen = String(col).length;
      for (const row of sheet.rows.slice(0, 400)) {
        const val = row[colIdx];
        const len = val !== undefined && val !== null ? String(val).length : 0;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(54, Math.max(11, maxLen + 3)) };
    });
    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  if (payload.sheets.length === 0) {
    const ws = XLSX.utils.aoa_to_sheet([[payload.title], ['Tidak ada data']]);
    XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
  }

  return { XLSX, wb };
}

export async function downloadReportAsExcel(
  payload: ReportExportPayload
): Promise<ReportFileSaveResult> {
  const { XLSX, wb } = await buildWorkbookFromPayload(payload);
  const fileName = `${sanitizeFileName(payload.fileBaseName)}.xlsx`;
  const xlsxArray = XLSX.write(wb, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer;
  return saveReportBytes(
    xlsxArray,
    fileName,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}

function getLastAutoTableFinalY(doc: JsPdfType): number | undefined {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
    ?.finalY;
}

export async function downloadReportAsPdf(
  payload: ReportExportPayload
): Promise<ReportFileSaveResult> {
  const [jspdfMod, autoTableMod] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const jsPDF = jspdfMod.jsPDF || jspdfMod.default;
  const autoTable = (
    typeof autoTableMod.default === 'function'
      ? autoTableMod.default
      : (autoTableMod as unknown as { autoTable?: AutoTableFn }).autoTable
  ) as AutoTableFn;

  if (typeof autoTable !== 'function') {
    throw new Error('Modul tabel PDF tidak dapat dimuat. Silakan muat ulang halaman.');
  }

  const orientation = payload.pdfOrientation || 'landscape';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  if (payload.buildCustomPdf) {
    await payload.buildCustomPdf(doc, autoTable);
  } else {
    const pageW = doc.internal.pageSize.getWidth();
    const marginX = 12;

    // Header band
    doc.setFillColor(11, 27, 54);
    doc.rect(0, 0, pageW, 24, 'F');
    doc.setDrawColor(212, 168, 83);
    doc.setLineWidth(0.7);
    doc.line(0, 24, pageW, 24);

    doc.setTextColor(231, 198, 117);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('ASTON INN MATARAM', marginX, 7.5);

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.text(sanitizePdfText(payload.title), marginX, 14.5);

    if (payload.subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(215, 224, 238);
      doc.text(sanitizePdfText(payload.subtitle), marginX, 20);
    }

    let cursorY = 30;

    if (payload.metaLines?.length) {
      doc.setTextColor(51, 65, 85);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      for (const line of payload.metaLines) {
        doc.text(sanitizePdfText(line), marginX, cursorY);
        cursorY += 4.5;
      }
      cursorY += 1.5;
    }

    if (payload.summaryMetrics?.length) {
      const boxCount = Math.min(payload.summaryMetrics.length, 4);
      const gap = 3;
      const boxW = (pageW - marginX * 2 - gap * (boxCount - 1)) / boxCount;
      payload.summaryMetrics.slice(0, boxCount).forEach((m, idx) => {
        const bx = marginX + idx * (boxW + gap);
        doc.setFillColor(245, 247, 250);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.roundedRect(bx, cursorY, boxW, 13, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(sanitizePdfText(m.label), bx + 3, cursorY + 4.8);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        doc.text(sanitizePdfText(m.value), bx + 3, cursorY + 10.2);
      });
      cursorY += 18;
    }

    payload.sheets.forEach((sheet, idx) => {
      if (idx > 0) {
        const prevFinal = getLastAutoTableFinalY(doc);
        cursorY = (prevFinal ?? cursorY) + 8;
        if (cursorY > doc.internal.pageSize.getHeight() - 32) {
          doc.addPage();
          cursorY = 16;
        }
      }

      if (payload.sheets.length > 1) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(11, 27, 54);
        doc.text(sanitizePdfText(sheet.name), marginX, cursorY);
        cursorY += 2.5;
      }

      const bodyRows: RowInput[] =
        sheet.rows.length > 0
          ? sheet.rows.map((r) => r.map((cell) => sanitizePdfText(cell)))
          : [
              [
                {
                  content: 'Tidak ada data pada periode/filter ini.',
                  colSpan: Math.max(1, sheet.columns.length),
                  styles: { halign: 'center', textColor: [100, 116, 139] },
                },
              ],
            ];

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, bottom: 14 },
        head: [sheet.columns.map((c) => sanitizePdfText(c))],
        body: bodyRows,
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 2.2,
          textColor: [15, 23, 42],
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
          overflow: 'linebreak',
        },
        headStyles: {
          fillColor: [14, 34, 66],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8,
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
      });
    });

    const totalPages = doc.getNumberOfPages();
    const pageH = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    for (let p = 1; p <= totalPages; p += 1) {
      doc.setPage(p);
      doc.text(
        `Aston Inn Mataram · Halaman ${p} dari ${totalPages}`,
        pageW - marginX,
        pageH - 6,
        { align: 'right' }
      );
    }
  }

  const fileName = `${sanitizeFileName(payload.fileBaseName)}.pdf`;
  const pdfBytes = doc.output('arraybuffer');
  return saveReportBytes(pdfBytes, fileName, 'application/pdf');
}

async function uploadWorkbookAsGoogleSheetOnce(
  wbBytes: ArrayBuffer,
  title: string,
  accessToken: string
): Promise<ExportedGoogleSheetResult> {
  const boundary = `aston_gsheet_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const metadataPart = JSON.stringify({
    name: title,
    mimeType: 'application/vnd.google-apps.spreadsheet',
  });

  const enc = new TextEncoder();
  const part1 = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n` +
      `--${boundary}\r\nContent-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet\r\n\r\n`
  );
  const part2 = new Uint8Array(wbBytes);
  const part3 = enc.encode(`\r\n--${boundary}--\r\n`);

  const body = new Blob([part1, part2, part3], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (res.status === 401 || res.status === 403) {
    throw new GoogleDriveAuthExpiredError(
      'Izin Google Drive berakhir atau belum aktif untuk ekspor Google Sheet.'
    );
  }

  const data = (await res.json().catch(() => null)) as {
    id?: string;
    name?: string;
    webViewLink?: string;
    error?: { message?: string };
  } | null;

  if (!res.ok || !data?.id) {
    throw new Error(
      data?.error?.message ||
        `Gagal mengekspor laporan ke Google Sheet (HTTP ${res.status}).`
    );
  }

  const sheetUrl =
    data.webViewLink ||
    `https://docs.google.com/spreadsheets/d/${encodeURIComponent(data.id)}/edit`;

  return {
    id: data.id,
    name: data.name || title,
    webViewLink: sheetUrl,
  };
}

export async function exportReportToGoogleSheet(
  payload: ReportExportPayload
): Promise<ExportedGoogleSheetResult> {
  const { XLSX, wb } = await buildWorkbookFromPayload(payload);
  const xlsxArray = XLSX.write(wb, {
    type: 'array',
    bookType: 'xlsx',
  }) as ArrayBuffer;

  const sheetTitle = payload.title || payload.fileBaseName;
  let token = getInMemoryDriveAccessToken();
  if (!token) {
    token = await connectGoogleDriveWithPopup();
  }

  try {
    return await uploadWorkbookAsGoogleSheetOnce(xlsxArray, sheetTitle, token);
  } catch (err) {
    if (err instanceof GoogleDriveAuthExpiredError) {
      token = await connectGoogleDriveWithPopup();
      return await uploadWorkbookAsGoogleSheetOnce(xlsxArray, sheetTitle, token);
    }
    throw err;
  }
}
