import React, { useCallback, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { RowInput } from 'jspdf-autotable';
import {
  MOD_SECTIONS_TEMPLATE,
  type ModSectionTemplate,
} from '../../data/modTemplate';
import type { ModSubSectionSubmission } from '../../services/modClient';
import { getClientWitaDateAndTime } from '../../utils/modScheduleUtils';
import { sanitizePdfText, type ReportExportPayload } from '../../utils/reportExporter';
import { ReportExportActions } from '../reports/ReportExportActions';

interface ModReportPrintViewProps {
  reportDate: string;
  currentUserName?: string;
  sections?: ModSectionTemplate[];
  submissions: ModSubSectionSubmission[];
}

function formatModReportDateLabel(yyyyMmDd: string): string {
  const m = yyyyMmDd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return yyyyMmDd;
  return `${Number(m[2])}/${Number(m[3])}/${m[1]}`;
}

function getSubmissionNextDayNote(
  submission: ModSubSectionSubmission | undefined,
  reportDate: string
): string {
  if (!submission?.submittedAt || !reportDate) return '';
  try {
    const subDate = getClientWitaDateAndTime(new Date(submission.submittedAt)).modDate;
    if (!subDate || subDate === reportDate) return '';
    const m = subDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `H+1 (${m[3]}/${m[2]})` : `H+1 (${subDate})`;
  } catch {
    return '';
  }
}

export const ModReportPrintView: React.FC<ModReportPrintViewProps> = ({
  reportDate,
  currentUserName,
  sections = MOD_SECTIONS_TEMPLATE,
  submissions,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'pending'>('all');
  const [sortBy, setSortBy] = useState<'default' | 'section_asc' | 'status'>('default');

  const totalSubCount = sections.reduce(
    (sum, sec) => sum + sec.subSections.length,
    0
  );
  const submissionBySubId = useMemo(() => {
    const map = new Map<string, ModSubSectionSubmission>();
    for (const s of submissions) {
      map.set(s.subSectionId, s);
    }
    return map;
  }, [submissions]);

  const filteredSections = useMemo(() => {
    const list = sections
      .map((sec) => {
        const subs = sec.subSections.filter((sub) => {
          const isDone = submissionBySubId.has(sub.id);
          if (statusFilter === 'done') return isDone;
          if (statusFilter === 'pending') return !isDone;
          return true;
        });
        const sortedSubs =
          sortBy === 'status'
            ? subs.slice().sort((a, b) => {
                const da = submissionBySubId.has(a.id) ? 0 : 1;
                const db = submissionBySubId.has(b.id) ? 0 : 1;
                return da - db;
              })
            : sortBy === 'section_asc'
              ? subs.slice().sort((a, b) => a.title.localeCompare(b.title, 'id'))
              : subs;
        return { ...sec, subSections: sortedSubs };
      })
      .filter((sec) => sec.subSections.length > 0);
    if (sortBy === 'section_asc') {
      return list.slice().sort((a, b) => a.title.localeCompare(b.title, 'id'));
    }
    return list;
  }, [sections, sortBy, statusFilter, submissionBySubId]);

  const distinctStaff = Array.from(
    new Set(submissions.map((s) => s.staffName).filter(Boolean))
  );
  const reportStaffName =
    distinctStaff.length > 0
      ? distinctStaff.join(' / ')
      : currentUserName || '-';

  const buildExportPayload = useCallback((): ReportExportPayload => {
    const dateLabel = formatModReportDateLabel(reportDate);
    const exportRows: (string | number)[][] = [];
    const summaryRows: (string | number)[][] = [];

    for (const sec of filteredSections) {
      let secDone = 0;
      for (const sub of sec.subSections) {
        const submission = submissionBySubId.get(sub.id);
        if (submission) secDone += 1;
        const nextDayNote = getSubmissionNextDayNote(submission, reportDate);
        const timeText = submission
          ? nextDayNote
            ? `${submission.submittedTimeWita} (${nextDayNote})`
            : submission.submittedTimeWita
          : '-';
        const staffText = submission ? submission.staffName : '-';
        const statusText = submission ? 'DONE' : 'BELUM';

        exportRows.push([
          sub.pdfHeaderNo ?? sub.no,
          sec.title,
          sub.pdfTitle || sub.title,
          'HEADER',
          '',
          '',
          sub.instruction || '',
          timeText,
          staffText,
          statusText,
        ]);

        for (const q of sub.questions) {
          const ans = submission?.answers?.[q.id];
          if (q.type === 'yes_no') {
            exportRows.push([
              sub.no,
              sec.title,
              q.label,
              'Yes/No',
              ans?.yesNo === 'yes' ? 'YES' : '',
              ans?.yesNo === 'no' ? 'NO' : '',
              ans?.remark || '',
              timeText,
              staffText,
              statusText,
            ]);
          } else if (q.type === 'text') {
            exportRows.push([
              sub.no,
              sec.title,
              q.label,
              'Text',
              '',
              '',
              ans?.textValue || '',
              timeText,
              staffText,
              statusText,
            ]);
          } else {
            exportRows.push([
              sub.no,
              sec.title,
              q.label,
              'Photo',
              '',
              '',
              ans?.photoUrl || ans?.photoFileName || '',
              timeText,
              staffText,
              statusText,
            ]);
          }
        }
      }
      summaryRows.push([
        sec.order,
        sec.title,
        secDone,
        sec.subSections.length,
        secDone === sec.subSections.length ? 'DONE' : 'PROSES',
      ]);
    }

    return {
      title: `MOD REPORT - Aston Inn Mataram (${dateLabel})`,
      subtitle: `Staff MOD: ${reportStaffName}`,
      fileBaseName: `MOD_Report_${reportDate || 'today'}`,
      metaLines: [
        `Name: ${reportStaffName}`,
        `Date of MOD: ${dateLabel}`,
        `Progress: ${submissions.length}/${totalSubCount} Done`,
      ],
      sheets: [
        {
          name: 'MOD Report',
          columns: [
            'No',
            'Section',
            'Operation',
            'Tipe',
            'Yes',
            'No',
            'Remark / Jawaban / Foto',
            'Time (WITA)',
            'Staff MOD',
            'Status',
          ],
          rows: exportRows,
        },
        {
          name: 'Ringkasan Section',
          columns: ['No', 'Section', 'Selesai', 'Total Sub', 'Status'],
          rows: summaryRows,
        },
      ],
      pdfOrientation: 'portrait',
      buildCustomPdf: (doc, autoTable) => {
        const pageW = doc.internal.pageSize.getWidth();
        const marginX = 10;
        const usableW = pageW - marginX * 2;

        // Official MOD Report Boxed Header
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(0.45);
        doc.rect(marginX, 10, usableW, 25);
        doc.line(marginX, 22, marginX + usableW, 22);
        doc.line(marginX, 28, marginX + usableW, 28);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(17);
        doc.setTextColor(29, 78, 137);
        doc.text('ASTON INN', pageW / 2, 16.5, { align: 'center' });
        doc.setFontSize(7.5);
        doc.text('M A T A R A M', pageW / 2, 20.5, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(0, 0, 0);
        doc.text('MOD REPORT', pageW / 2, 26.2, { align: 'center' });

        doc.setFontSize(8.5);
        doc.line(marginX + 18, 28, marginX + 18, 35);
        doc.line(marginX + usableW - 52, 28, marginX + usableW - 52, 35);
        doc.line(marginX + usableW - 24, 28, marginX + usableW - 24, 35);
        doc.text('Name:', marginX + 2, 32.5);
        doc.setFont('helvetica', 'normal');
        doc.text(
          sanitizePdfText(reportStaffName).slice(0, 48),
          marginX + 20,
          32.5
        );
        doc.setFont('helvetica', 'bold');
        doc.text('Date of MOD:', marginX + usableW - 50, 32.5);
        doc.text(sanitizePdfText(dateLabel), marginX + usableW - 12, 32.5, {
          align: 'center',
        });

        const tableBody: RowInput[] = [];
        for (const sec of sections) {
          tableBody.push([
            {
              content: sanitizePdfText(sec.title),
              colSpan: 6,
              styles: {
                fillColor: [217, 217, 217],
                fontStyle: 'bold',
                textColor: [0, 0, 0],
                fontSize: 8,
              },
            },
          ]);

          for (const sub of sec.subSections) {
            const submission = submissionBySubId.get(sub.id);
            const rowCount = sub.questions.length + 1;
            const displayNo = String(sub.pdfHeaderNo ?? sub.no ?? '');
            const nextDayNote = getSubmissionNextDayNote(submission, reportDate);
            const timeLabel = submission
              ? `${sanitizePdfText(submission.submittedTimeWita)}${nextDayNote ? `\n${sanitizePdfText(nextDayNote)}` : ''}\nDONE`
              : '-';

            tableBody.push([
              {
                content: displayNo,
                rowSpan: rowCount,
                styles: {
                  halign: 'center',
                  valign: 'top',
                  fontStyle: 'bold',
                },
              },
              {
                content: sanitizePdfText(sub.pdfTitle || sub.title),
                colSpan: 3,
                styles: {
                  fontStyle: 'bold',
                  textColor: [17, 85, 204],
                },
              },
              {
                content: sanitizePdfText(sub.instruction || ''),
                styles: {
                  fillColor: [248, 250, 252],
                },
              },
              {
                content: timeLabel,
                rowSpan: rowCount,
                styles: {
                  halign: 'center',
                  valign: 'top',
                  fontStyle: submission ? 'bold' : 'normal',
                  textColor: submission ? [4, 120, 87] : [148, 163, 184],
                },
              },
            ]);

            for (const q of sub.questions) {
              const ans = submission?.answers?.[q.id];
              if (q.type === 'yes_no') {
                tableBody.push([
                  sanitizePdfText(q.label),
                  {
                    content: ans?.yesNo === 'yes' ? 'v' : '',
                    styles: {
                      halign: 'center',
                      fontStyle: 'bold',
                      textColor: [4, 120, 87],
                    },
                  },
                  {
                    content: ans?.yesNo === 'no' ? 'x' : '',
                    styles: {
                      halign: 'center',
                      fontStyle: 'bold',
                      textColor: [185, 28, 28],
                    },
                  },
                  sanitizePdfText(ans?.remark || ''),
                ]);
              } else if (q.type === 'text') {
                tableBody.push([
                  sanitizePdfText(q.label),
                  {
                    content: sanitizePdfText(ans?.textValue || ''),
                    colSpan: 3,
                    styles: { textColor: [0, 0, 0] },
                  },
                ]);
              } else {
                const isDataImg = Boolean(ans?.photoUrl?.startsWith('data:image/'));
                const photoText = ans?.photoUrl
                  ? isDataImg
                    ? `${q.label}\n${ans.photoFileName || ''}`.trim()
                    : `${q.label}\n[${ans.photoFileName || 'Foto'}] ${ans.photoUrl}`
                  : q.label;
                tableBody.push([
                  {
                    content: sanitizePdfText(photoText),
                    colSpan: 4,
                    styles: isDataImg
                      ? { minCellHeight: 24, cellPadding: { top: 2, right: 32, bottom: 2, left: 1.5 } }
                      : undefined,
                    // @ts-expect-error attach inline image data for didDrawCell
                    _photoDataUrl: isDataImg ? ans?.photoUrl : undefined,
                  },
                ]);
              }
            }
          }
        }

        autoTable(doc, {
          startY: 37,
          margin: { left: marginX, right: marginX, bottom: 12 },
          head: [['No', 'Operation', 'Yes', 'No', 'Remark', 'Time']],
          body: tableBody,
          theme: 'grid',
          styles: {
            font: 'helvetica',
            fontSize: 7.2,
            cellPadding: 1.5,
            textColor: [0, 0, 0],
            lineColor: [0, 0, 0],
            lineWidth: 0.2,
            overflow: 'linebreak',
          },
          headStyles: {
            fillColor: [226, 232, 240],
            textColor: [0, 0, 0],
            fontStyle: 'bold',
            halign: 'center',
          },
          columnStyles: {
            0: { cellWidth: 10 },
            1: { cellWidth: 68 },
            2: { cellWidth: 9 },
            3: { cellWidth: 9 },
            4: { cellWidth: usableW - 116 },
            5: { cellWidth: 20 },
          },
          didDrawCell: (data) => {
            if (data.section !== 'body') return;
            const raw = data.cell.raw as { _photoDataUrl?: string } | undefined;
            if (!raw?._photoDataUrl) return;
            try {
              const fmt = raw._photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
              const imgW = 26;
              const imgH = 20;
              const x = data.cell.x + data.cell.width - imgW - 2;
              const y = data.cell.y + 2;
              doc.addImage(raw._photoDataUrl, fmt, x, y, imgW, imgH);
            } catch {
              // Ignore malformed image data during PDF export
            }
          },
        });

        const totalPages = doc.getNumberOfPages();
        const pageH = doc.internal.pageSize.getHeight();
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        for (let p = 1; p <= totalPages; p += 1) {
          doc.setPage(p);
          doc.text(
            `MOD Report · Halaman ${p} dari ${totalPages}`,
            pageW - marginX,
            pageH - 5,
            { align: 'right' }
          );
        }
      },
    };
  }, [filteredSections, reportDate, reportStaffName, submissionBySubId, submissions.length, totalSubCount]);

  return (
    <div className="space-y-4">
      <div className="print:hidden space-y-3 rounded-2xl border border-[#1E3A63] bg-[#0E2242] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h3 className="font-display text-sm sm:text-base font-bold text-white">
              MOD Report
            </h3>
            <span className="text-xs text-[#E7C675] font-semibold tabular-nums">
              {submissions.length}/{totalSubCount} Done
            </span>
          </div>

          <ReportExportActions buildExportPayload={buildExportPayload} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[#1E3A63]">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Filter Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'done' | 'pending')}
              className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
            >
              <option value="all">Semua Sub-Section</option>
              <option value="done">Sudah Selesai (Done)</option>
              <option value="pending">Belum Selesai</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
              Urutkan (Sort By)
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'default' | 'section_asc' | 'status')}
              className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
            >
              <option value="default">Urutan Form Standar</option>
              <option value="section_asc">Nama Section (A–Z)</option>
              <option value="status">Status (Done dulu)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Printable Official White Sheet */}
      <div className="bg-white text-black rounded-xl border border-slate-300 shadow-lg p-4 sm:p-6 print:p-0 print:shadow-none print:border-0 print:rounded-none overflow-x-auto">
        <div className="min-w-[760px] max-w-[980px] mx-auto text-[11px] leading-snug font-sans">
          {/* Header Block matching MOD Report PDF */}
          <div className="border-2 border-black">
            <div className="grid grid-cols-12 items-center border-b border-black py-2 px-3">
              <div className="col-span-3" />
              <div className="col-span-6 text-center">
                <div className="text-2xl sm:text-3xl font-light tracking-[0.14em] text-[#1D4E89] leading-none">
                  ASTON
                  <span className="text-sm align-top font-normal tracking-normal ml-1 text-[#1D4E89]">
                    INN
                  </span>
                </div>
                <div className="text-[10px] tracking-[0.28em] text-[#1D4E89] uppercase mt-0.5">
                  MATARAM
                </div>
              </div>
              <div className="col-span-3 text-right text-[10px] text-slate-600 tabular-nums">
                {submissions.length}/{totalSubCount} Done
              </div>
            </div>

            <div className="border-b-2 border-black py-1 text-center font-bold text-sm tracking-wide uppercase">
              MOD REPORT
            </div>

            <div className="grid grid-cols-12 text-xs">
              <div className="col-span-1 border-r border-black px-2 py-1 font-bold">
                Name:
              </div>
              <div className="col-span-6 border-r border-black px-2 py-1 font-semibold">
                {reportStaffName}
              </div>
              <div className="col-span-3 border-r border-black px-2 py-1 font-bold text-right">
                Date of MOD:
              </div>
              <div className="col-span-2 px-2 py-1 font-bold text-center tabular-nums">
                {formatModReportDateLabel(reportDate)}
              </div>
            </div>
          </div>

          {/* Checklist Table */}
          <table className="w-full border-collapse border-x-2 border-b-2 border-black mt-2 text-[10.5px]">
            <thead>
              <tr className="bg-slate-200 font-bold text-center border-y-2 border-black">
                <th className="border border-black px-1.5 py-1.5 w-[38px]">
                  No
                </th>
                <th className="border border-black px-2 py-1.5 text-left w-[300px]">
                  Operation
                </th>
                <th className="border border-black px-1 py-1.5 w-[34px]">
                  Yes
                </th>
                <th className="border border-black px-1 py-1.5 w-[34px]">
                  No
                </th>
                <th className="border border-black px-2 py-1.5">
                  Remark
                </th>
                <th className="border border-black px-1.5 py-1.5 w-[78px]">
                  Time
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredSections.map((sec) => {
                return (
                  <React.Fragment key={sec.id}>
                    <tr className="bg-[#D9D9D9] font-bold">
                      <td
                        colSpan={6}
                        className="border border-black px-2 py-1 text-[11px]"
                      >
                        {sec.title}
                      </td>
                    </tr>

                    {sec.subSections.map((sub) => {
                      const submission = submissionBySubId.get(sub.id);
                      const rowCount = sub.questions.length + 1;
                      const displayNo = sub.pdfHeaderNo ?? sub.no;
                      const isDone = Boolean(submission);

                      return (
                        <React.Fragment key={sub.id}>
                          <tr>
                            <td
                              rowSpan={rowCount}
                              className="border border-black px-1.5 py-1 text-center align-top font-semibold tabular-nums"
                            >
                              {displayNo}
                            </td>
                            <td
                              colSpan={3}
                              className="border border-black px-2 py-1 font-semibold text-[#1155CC]"
                            >
                              {sub.pdfTitle || sub.title}
                            </td>
                            <td className="border border-black px-2 py-1 bg-slate-50/70">
                              {sub.instruction || ''}
                            </td>
                            <td
                              rowSpan={rowCount}
                              className="border border-black px-1.5 py-1 text-center align-top tabular-nums"
                            >
                              {isDone && submission ? (
                                <div className="space-y-0.5">
                                  <div className="font-bold text-black">
                                    {submission.submittedTimeWita}
                                  </div>
                                  {getSubmissionNextDayNote(submission, reportDate) && (
                                    <div className="text-[8.5px] font-semibold text-[#1D4E89]">
                                      {getSubmissionNextDayNote(submission, reportDate)}
                                    </div>
                                  )}
                                  <div className="text-[9px] font-bold uppercase text-emerald-700">
                                    DONE
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>

                          {sub.questions.map((q) => {
                            const ans = submission?.answers?.[q.id];
                            if (q.type === 'yes_no') {
                              return (
                                <tr key={q.id}>
                                  <td className="border border-black px-2 py-1 align-top">
                                    {q.label}
                                  </td>
                                  <td className="border border-black px-1 py-1 text-center font-bold text-emerald-700">
                                    {ans?.yesNo === 'yes' ? '✓' : ''}
                                  </td>
                                  <td className="border border-black px-1 py-1 text-center font-bold text-red-700">
                                    {ans?.yesNo === 'no' ? '✓' : ''}
                                  </td>
                                  <td className="border border-black px-2 py-1 align-top">
                                    {ans?.remark || ''}
                                  </td>
                                </tr>
                              );
                            }

                            if (q.type === 'text') {
                              return (
                                <tr key={q.id}>
                                  <td className="border border-black px-2 py-1 align-top">
                                    {q.label}
                                  </td>
                                  <td
                                    colSpan={3}
                                    className="border border-black px-2 py-1 align-top font-medium text-black"
                                  >
                                    {ans?.textValue || ''}
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr key={q.id}>
                                <td
                                  colSpan={4}
                                  className="border border-black px-2 py-1 align-top"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span>{q.label}</span>
                                    {ans?.photoUrl && (
                                      <div className="inline-flex items-center gap-2">
                                        <img
                                          src={ans.photoUrl}
                                          alt={q.label}
                                          className="h-12 w-16 object-cover border border-slate-300 rounded"
                                        />
                                        <a
                                          href={ans.photoUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="print:hidden text-[10px] text-[#1155CC] underline inline-flex items-center gap-0.5"
                                        >
                                          <span>Foto</span>
                                          <ExternalLink className="w-2.5 h-2.5" />
                                        </a>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
