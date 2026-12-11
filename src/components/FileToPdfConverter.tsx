import React, { useCallback, useId, useMemo, useRef, useState } from 'react';
import type { jsPDF as JsPdfType } from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { SupportedLocale } from '../types/fleet';

interface FileToPdfConverterProps {
  locale?: SupportedLocale;
}

type QueuedFileKind = 'image' | 'spreadsheet' | 'document';

interface QueuedFileItem {
  id: string;
  file: File;
  kind: QueuedFileKind;
  ext: string;
  previewUrl?: string;
}

type PaperSizeOption = 'a4' | 'letter' | 'fit';
type OrientationOption = 'auto' | 'portrait' | 'landscape';

const ACCEPTED_EXTENSIONS =
  '.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg,.pdf,.xlsx,.xls,.csv,.tsv,.txt,.md,.log,.json,.html,.htm,.docx';

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function detectFileKind(file: File): QueuedFileKind | null {
  const ext = getFileExtension(file.name);
  if (
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg'].includes(ext) ||
    file.type.startsWith('image/')
  ) {
    return 'image';
  }
  if (['xlsx', 'xls', 'csv', 'tsv'].includes(ext)) {
    return 'spreadsheet';
  }
  if (['txt', 'md', 'log', 'json', 'html', 'htm', 'docx'].includes(ext)) {
    return 'document';
  }
  return null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeOutputFilename(raw: string): string {
  const clean = raw
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ');
  return clean ? `${clean}.pdf` : 'Dokumen-Aston.pdf';
}

async function readImageDimensionsAndDataUrl(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  format: 'JPEG' | 'PNG';
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Gagal membaca gambar ${file.name}.`));
      el.src = objectUrl;
    });

    const naturalW = Math.max(1, img.naturalWidth || img.width || 1000);
    const naturalH = Math.max(1, img.naturalHeight || img.height || 1000);
    const maxDim = 2200;
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas tidak tersedia di browser ini.');
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const isPngLike =
      file.type === 'image/png' || getFileExtension(file.name) === 'png';
    return {
      dataUrl: canvas.toDataURL(isPngLike ? 'image/png' : 'image/jpeg', 0.92),
      width: targetW,
      height: targetH,
      format: isPngLike ? 'PNG' : 'JPEG',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser tidak mendukung dekompresi DOCX.');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy.buffer])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function extractDocxParagraphs(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`File ${file.name} bukan dokumen DOCX yang valid.`);
  }

  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');

  let ptr = cdOffset;
  const cdEnd = cdOffset + cdSize;
  let documentXmlBytes: Uint8Array | null = null;

  while (ptr + 46 <= cdEnd && ptr + 46 <= buf.length) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const compressionMethod = view.getUint16(ptr + 10, true);
    const compressedSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    const entryName = decoder.decode(
      buf.subarray(ptr + 46, ptr + 46 + nameLen)
    );

    if (entryName === 'word/document.xml') {
      if (
        localHeaderOffset + 30 <= buf.length &&
        view.getUint32(localHeaderOffset, true) === 0x04034b50
      ) {
        const localNameLen = view.getUint16(localHeaderOffset + 26, true);
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const rawEntry = buf.subarray(dataStart, dataStart + compressedSize);
        if (compressionMethod === 0) {
          documentXmlBytes = rawEntry;
        } else if (compressionMethod === 8) {
          documentXmlBytes = await inflateRawBytes(rawEntry);
        } else {
          throw new Error(
            `Metode kompresi DOCX (${compressionMethod}) belum didukung.`
          );
        }
      }
      break;
    }

    ptr += 46 + nameLen + extraLen + commentLen;
  }

  if (!documentXmlBytes) {
    throw new Error(`Isi dokumen word/document.xml tidak ditemukan di ${file.name}.`);
  }

  const xmlText = decoder.decode(documentXmlBytes);
  const parsed = new DOMParser().parseFromString(xmlText, 'application/xml');
  const paragraphs = Array.from(parsed.getElementsByTagName('w:p'));
  const lines = paragraphs
    .map((p) => {
      const texts = Array.from(p.getElementsByTagName('w:t')).map(
        (t) => t.textContent || ''
      );
      return texts.join('').trimEnd();
    })
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1].length > 0));

  return lines.join('\n').trim() || '(Dokumen kosong)';
}

async function extractDocumentText(file: File, ext: string): Promise<string> {
  if (ext === 'docx') {
    return extractDocxParagraphs(file);
  }
  const rawText = await file.text();
  if (ext === 'json') {
    try {
      return JSON.stringify(JSON.parse(rawText), null, 2);
    } catch {
      return rawText;
    }
  }
  if (ext === 'html' || ext === 'htm') {
    const parsed = new DOMParser().parseFromString(rawText, 'text/html');
    return (parsed.body?.innerText || parsed.body?.textContent || rawText).trim();
  }
  return rawText;
}

export const FileToPdfConverter: React.FC<FileToPdfConverterProps> = ({
  locale = 'id',
}) => {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<QueuedFileItem[]>([]);
  const [paperSize, setPaperSize] = useState<PaperSizeOption>('a4');
  const [orientation, setOrientation] = useState<OrientationOption>('auto');
  const [outputName, setOutputName] = useState('Dokumen-Aston');
  const [converting, setConverting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const isId = locale === 'id';

  const addSelectedFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const added: QueuedFileItem[] = [];
    const rejected: string[] = [];

    for (const file of incoming) {
      const ext = getFileExtension(file.name);
      if (ext === 'pdf') {
        rejected.push(`${file.name} (sudah berformat PDF)`);
        continue;
      }
      const kind = detectFileKind(file);
      if (!kind) {
        rejected.push(`${file.name} (format belum didukung)`);
        continue;
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        kind,
        ext: ext || 'file',
        previewUrl:
          kind === 'image' ? URL.createObjectURL(file) : undefined,
      });
    }

    if (added.length > 0) {
      setFiles((prev) => {
        const next = [...prev, ...added];
        if (prev.length === 0 && added[0]) {
          const base = added[0].file.name.replace(/\.[^.]+$/, '');
          if (base) setOutputName(base);
        }
        return next;
      });
    }

    if (rejected.length > 0) {
      setStatusMessage({
        type: 'err',
        text: isId
          ? `Sebagian file dilewati: ${rejected.join(', ')}`
          : `Skipped unsupported files: ${rejected.join(', ')}`,
      });
    } else if (added.length > 0) {
      setStatusMessage(null);
    }
  }, [isId]);

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const clearFiles = () => {
    setFiles((prev) => {
      for (const item of prev) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      return [];
    });
    setStatusMessage(null);
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    setFiles((prev) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const hasNonImage = useMemo(
    () => files.some((f) => f.kind !== 'image'),
    [files]
  );

  const handleConvert = async () => {
    if (files.length === 0 || converting) return;
    setConverting(true);
    setStatusMessage(null);

    try {
      const { jsPDF } = await import('jspdf');
      const docState: { instance: JsPdfType | null } = { instance: null };
      const effectiveFormat = paperSize === 'fit' && hasNonImage ? 'a4' : paperSize;

      const ensurePage = (
        preferredOrientation: 'portrait' | 'landscape',
        customSize?: [number, number]
      ): JsPdfType => {
        const finalOrientation: 'portrait' | 'landscape' =
          orientation === 'auto' ? preferredOrientation : orientation;

        if (!docState.instance) {
          docState.instance = new jsPDF({
            orientation: finalOrientation,
            unit: 'pt',
            format: customSize || (effectiveFormat === 'letter' ? 'letter' : 'a4'),
            compress: true,
          });
          return docState.instance;
        }

        if (customSize) {
          docState.instance.addPage(customSize, finalOrientation);
        } else {
          docState.instance.addPage(
            effectiveFormat === 'letter' ? 'letter' : 'a4',
            finalOrientation
          );
        }
        return docState.instance;
      };

      for (const item of files) {
        if (item.kind === 'image') {
          const imgInfo = await readImageDimensionsAndDataUrl(item.file);
          const isLandscapeImg = imgInfo.width > imgInfo.height;

          if (paperSize === 'fit') {
            const pdf = ensurePage(
              isLandscapeImg ? 'landscape' : 'portrait',
              [imgInfo.width, imgInfo.height]
            );
            const pageW = pdf.internal.pageSize.getWidth();
            const pageH = pdf.internal.pageSize.getHeight();
            const ratio = Math.min(pageW / imgInfo.width, pageH / imgInfo.height);
            const drawW = imgInfo.width * ratio;
            const drawH = imgInfo.height * ratio;
            const x = (pageW - drawW) / 2;
            const y = (pageH - drawH) / 2;
            pdf.addImage(imgInfo.dataUrl, imgInfo.format, x, y, drawW, drawH, undefined, 'FAST');
          } else {
            const pdf = ensurePage(isLandscapeImg ? 'landscape' : 'portrait');
            const pageW = pdf.internal.pageSize.getWidth();
            const pageH = pdf.internal.pageSize.getHeight();
            const margin = 24;
            const availW = pageW - margin * 2;
            const availH = pageH - margin * 2;
            const ratio = Math.min(availW / imgInfo.width, availH / imgInfo.height);
            const drawW = imgInfo.width * ratio;
            const drawH = imgInfo.height * ratio;
            const x = (pageW - drawW) / 2;
            const y = (pageH - drawH) / 2;
            pdf.addImage(imgInfo.dataUrl, imgInfo.format, x, y, drawW, drawH, undefined, 'FAST');
          }
          continue;
        }

        if (item.kind === 'spreadsheet') {
          const [XLSX, { default: autoTable }] = await Promise.all([
            import('xlsx'),
            import('jspdf-autotable'),
          ]);
          const buffer = await item.file.arrayBuffer();
          const workbook = XLSX.read(buffer, { type: 'array' });
          const sheetNames = workbook.SheetNames;
          if (sheetNames.length === 0) {
            throw new Error(`File ${item.file.name} tidak memiliki lembar data.`);
          }

          for (const sheetName of sheetNames) {
            const sheet = workbook.Sheets[sheetName];
            const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
              header: 1,
              raw: false,
              defval: '',
            });
            const normalizedRows = rows
              .map((row) =>
                Array.isArray(row)
                  ? row.map((cell) =>
                      cell === null || cell === undefined ? '' : String(cell)
                    )
                  : []
              )
              .filter((row) => row.some((c) => c.trim().length > 0));

            const maxCols = Math.max(
              1,
              ...normalizedRows.map((r) => r.length)
            );
            const pdf = ensurePage(maxCols >= 6 ? 'landscape' : 'portrait');

            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(11);
            pdf.setTextColor(15, 23, 42);
            const sheetTitle =
              sheetNames.length > 1
                ? `${item.file.name} — ${sheetName}`
                : item.file.name;
            pdf.text(sheetTitle, 32, 34);

            if (normalizedRows.length === 0) {
              pdf.setFont('helvetica', 'normal');
              pdf.setFontSize(10);
              pdf.text('(Sheet kosong)', 32, 56);
              continue;
            }

            const padded = normalizedRows.map((r) => {
              const copy = [...r];
              while (copy.length < maxCols) copy.push('');
              return copy;
            });
            const head = padded.length > 1 ? [padded[0]] : undefined;
            const body = padded.length > 1 ? padded.slice(1) : padded;

            autoTable(pdf, {
              startY: 46,
              head,
              body,
              margin: { left: 28, right: 28, top: 36, bottom: 32 },
              styles: {
                fontSize: maxCols >= 8 ? 7.5 : 8.5,
                cellPadding: 4,
                overflow: 'linebreak',
                textColor: [30, 41, 59],
              },
              headStyles: {
                fillColor: [11, 27, 54],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
              },
              alternateRowStyles: {
                fillColor: [248, 250, 252],
              },
            });
          }
          continue;
        }

        // Document text (.txt, .md, .json, .html, .docx, .log)
        const text = await extractDocumentText(item.file, item.ext);
        const pdf = ensurePage('portrait');
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const marginX = 40;
        const marginTop = 44;
        const marginBottom = 40;
        const maxTextWidth = pageW - marginX * 2;
        const lineHeight = 14.5;

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(12);
        pdf.setTextColor(15, 23, 42);
        pdf.text(item.file.name, marginX, marginTop);

        pdf.setDrawColor(203, 213, 225);
        pdf.line(marginX, marginTop + 8, pageW - marginX, marginTop + 8);

        pdf.setFont(item.ext === 'json' || item.ext === 'log' ? 'courier' : 'helvetica', 'normal');
        pdf.setFontSize(10);
        pdf.setTextColor(30, 41, 59);

        let cursorY = marginTop + 26;
        const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
        for (const para of paragraphs) {
          const wrappedLines = para.trim()
            ? (pdf.splitTextToSize(para, maxTextWidth) as string[])
            : [''];
          for (const line of wrappedLines) {
            if (cursorY + lineHeight > pageH - marginBottom) {
              ensurePage('portrait');
              pdf.setFont(
                item.ext === 'json' || item.ext === 'log' ? 'courier' : 'helvetica',
                'normal'
              );
              pdf.setFontSize(10);
              pdf.setTextColor(30, 41, 59);
              cursorY = marginTop;
            }
            if (line) {
              pdf.text(line, marginX, cursorY);
            }
            cursorY += line ? lineHeight : lineHeight * 0.7;
          }
        }
      }

      const finalDoc = docState.instance;
      if (!finalDoc) {
        throw new Error('Tidak ada file yang diproses.');
      }

      const finalFilename = sanitizeOutputFilename(outputName);
      finalDoc.save(finalFilename);
      setStatusMessage({
        type: 'ok',
        text: isId
          ? `PDF "${finalFilename}" berhasil dibuat dan diunduh.`
          : `PDF "${finalFilename}" converted and downloaded.`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : isId
              ? 'Gagal mengonversi file ke PDF.'
              : 'Failed to convert files to PDF.',
      });
    } finally {
      setConverting(false);
    }
  };

  return (
    <section
      aria-label={isId ? 'Converter File ke PDF' : 'File to PDF Converter'}
      className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-3.5 sm:p-5 space-y-4 text-slate-100 overflow-hidden"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-sm sm:text-base font-bold text-white">
            {isId ? 'Converter File ke PDF' : 'File to PDF Converter'}
          </h2>
          <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
            {isId
              ? 'Gabung foto (JPG, PNG, WEBP), Excel/CSV, Word (DOCX), atau teks menjadi 1 file PDF langsung di HP.'
              : 'Combine photos (JPG, PNG, WEBP), Excel/CSV, Word (DOCX), or text into a single PDF directly on your device.'}
          </p>
        </div>
      </div>

      {/* Dropzone & File Picker */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.length) {
            addSelectedFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed p-4 sm:p-5 text-center transition-colors ${
          dragOver
            ? 'border-[#D4A853] bg-[#132B52]'
            : 'border-[#254578] bg-[#071122]'
        }`}
      >
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_EXTENSIONS}
          onChange={(e) => {
            if (e.target.files?.length) {
              addSelectedFiles(e.target.files);
            }
            e.target.value = '';
          }}
          className="sr-only"
        />

        <div className="flex flex-col items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center">
            <FileUp className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-full">
            <p className="text-xs sm:text-sm font-semibold text-white">
              {isId
                ? 'Pilih 1 atau banyak file untuk diubah ke PDF'
                : 'Choose one or more files to convert to PDF'}
            </p>
            <p className="text-[11px] text-slate-400 break-words">
              JPG · PNG · WEBP · XLSX · CSV · DOCX · TXT · HTML
            </p>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs sm:text-sm font-semibold text-[#E7C675] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <FileUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isId ? 'Pilih File dari Perangkat' : 'Select Files'}</span>
          </button>
        </div>
      </div>

      {/* Selected File List */}
      {files.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
            <span className="font-semibold text-white tabular-nums">
              {isId
                ? `${files.length} file siap dikonversi`
                : `${files.length} files queued`}
            </span>
            <button
              type="button"
              onClick={clearFiles}
              className="text-xs font-medium text-red-300 hover:text-red-200 min-h-[32px] px-2 rounded-lg hover:bg-red-500/10 transition-colors cursor-pointer"
            >
              {isId ? 'Hapus Semua' : 'Clear All'}
            </button>
          </div>

          <div className="divide-y divide-[#1E3A63] rounded-xl border border-[#1E3A63] bg-[#071122] overflow-hidden">
            {files.map((item, idx) => {
              const Icon =
                item.kind === 'image'
                  ? ImageIcon
                  : item.kind === 'spreadsheet'
                    ? FileSpreadsheet
                    : FileText;
              return (
                <div
                  key={item.id}
                  className="px-3 py-2.5 flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-9 h-9 rounded-lg object-cover border border-[#254578] shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-lg bg-[#132B52] border border-[#254578] text-[#E7C675] flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white truncate">
                        {idx + 1}. {item.file.name}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums truncate">
                        {item.ext.toUpperCase()} · {formatFileSize(item.file.size)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveFile(idx, -1)}
                      disabled={idx === 0 || converting}
                      aria-label={isId ? 'Geser ke atas' : 'Move up'}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveFile(idx, 1)}
                      disabled={idx === files.length - 1 || converting}
                      aria-label={isId ? 'Geser ke bawah' : 'Move down'}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-[#254578] bg-[#132B52] text-slate-300 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFile(item.id)}
                      disabled={converting}
                      aria-label={isId ? 'Hapus file' : 'Remove file'}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20 disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* PDF Options & Action */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="min-w-0">
              <label
                htmlFor={`${inputId}-paper`}
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                {isId ? 'Ukuran Kertas' : 'Paper Size'}
              </label>
              <select
                id={`${inputId}-paper`}
                value={paperSize}
                onChange={(e) => setPaperSize(e.target.value as PaperSizeOption)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#254578] bg-[#071122] text-xs font-medium text-white focus:outline-none focus:border-[#D4A853]"
              >
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
                {!hasNonImage && (
                  <option value="fit">
                    {isId ? 'Sesuai Ukuran Gambar' : 'Fit to Image'}
                  </option>
                )}
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor={`${inputId}-orient`}
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                {isId ? 'Orientasi' : 'Orientation'}
              </label>
              <select
                id={`${inputId}-orient`}
                value={orientation}
                onChange={(e) =>
                  setOrientation(e.target.value as OrientationOption)
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-[#254578] bg-[#071122] text-xs font-medium text-white focus:outline-none focus:border-[#D4A853]"
              >
                <option value="auto">{isId ? 'Otomatis' : 'Auto'}</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>

            <div className="min-w-0">
              <label
                htmlFor={`${inputId}-filename`}
                className="block text-[11px] font-medium text-slate-400 mb-1"
              >
                {isId ? 'Nama File PDF' : 'Output PDF Name'}
              </label>
              <input
                id={`${inputId}-filename`}
                type="text"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                placeholder="Dokumen-Aston"
                className="w-full min-w-0 min-h-[42px] px-3 rounded-xl border border-[#254578] bg-[#071122] text-xs font-medium text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleConvert()}
            disabled={converting || files.length === 0}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] disabled:opacity-55 text-[#081428] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {converting ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <FileText className="w-4 h-4 shrink-0" />
            )}
            <span>
              {converting
                ? isId
                  ? 'Mengonversi ke PDF...'
                  : 'Converting to PDF...'
                : isId
                  ? 'Convert & Unduh PDF'
                  : 'Convert & Download PDF'}
            </span>
          </button>
        </div>
      )}

      {statusMessage && (
        <div
          role={statusMessage.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2 ${
            statusMessage.type === 'ok'
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
              : 'border-red-400/40 bg-red-500/15 text-red-200'
          }`}
        >
          {statusMessage.type === 'ok' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
          )}
          <span className="min-w-0 break-words">{statusMessage.text}</span>
        </div>
      )}
    </section>
  );
};
