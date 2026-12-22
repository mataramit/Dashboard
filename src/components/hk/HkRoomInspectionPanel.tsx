import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { RowInput } from 'jspdf-autotable';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BedDouble,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  HkRoomInspectionSubmission,
  HkRoomItemAnswer,
  HkRoomSectionTemplate,
} from '../../data/hkRoomTemplate';
import type { AuthUserSession } from '../../services/authClient';
import {
  approveHkRoomInspection,
  compressHkPhotoToDataUrl,
  createHkRoomQuestion,
  createHkRoomSection,
  deleteHkRoomInspection,
  deleteHkRoomQuestion,
  deleteHkRoomSection,
  moveHkRoomQuestion,
  reopenHkRoomInspection,
  submitHkRoomInspection,
  updateHkRoomQuestion,
  updateHkRoomSection,
  type HkSnapshot,
} from '../../services/hkClient';
import {
  sanitizePdfText,
  type ReportExportPayload,
} from '../../utils/reportExporter';
import { ReportExportActions } from '../reports/ReportExportActions';
import { HkPhotoThumb } from './HkPhotoThumb';

type RoomMode = 'form' | 'approval' | 'report' | 'settings';

interface HkRoomInspectionPanelProps {
  user: AuthUserSession | null;
  snapshot: HkSnapshot;
  canRoom: boolean;
  canRoomLeader: boolean;
  canSettings: boolean;
  currentActorKey: string;
  onSnapshotUpdate: (next: HkSnapshot) => void;
  onPreviewPhoto: (photo: { src: string; caption: string }) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string | null) => void;
}

interface RoomAnswerDraft {
  status: 'yes' | 'no' | null;
  remark: string;
}

function formatDateDisplay(yyyyMmDd?: string): string {
  if (!yyyyMmDd) return '-';
  const m = yyyyMmDd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return yyyyMmDd;
  return `${Number(m[2])}/${Number(m[3])}/${m[1]}`;
}

function groupAnswersBySection(
  inspection: HkRoomInspectionSubmission
): Array<{
  sectionId: string;
  sectionNo: number;
  sectionTitle: string;
  items: HkRoomItemAnswer[];
}> {
  const ordered =
    Array.isArray(inspection.orderedItems) && inspection.orderedItems.length > 0
      ? inspection.orderedItems
      : Object.values(inspection.answers || {});
  const map = new Map<
    string,
    {
      sectionId: string;
      sectionNo: number;
      sectionTitle: string;
      items: HkRoomItemAnswer[];
    }
  >();
  for (const item of ordered) {
    if (!item) continue;
    const key = item.sectionId || `${item.sectionNoSnapshot}-${item.sectionTitleSnapshot}`;
    let group = map.get(key);
    if (!group) {
      group = {
        sectionId: item.sectionId,
        sectionNo: item.sectionNoSnapshot || map.size + 1,
        sectionTitle: item.sectionTitleSnapshot || 'Checklist',
        items: [],
      };
      map.set(key, group);
    }
    group.items.push(item);
  }
  return Array.from(map.values()).sort((a, b) => a.sectionNo - b.sectionNo);
}

export const HkRoomInspectionPanel: React.FC<HkRoomInspectionPanelProps> = ({
  user,
  snapshot,
  canRoom,
  canRoomLeader,
  canSettings,
  currentActorKey,
  onSnapshotUpdate,
  onPreviewPhoto,
  onNotify,
  onError,
}) => {
  const sections: HkRoomSectionTemplate[] = useMemo(
    () => snapshot.roomSections ?? [],
    [snapshot.roomSections]
  );
  const inspections: HkRoomInspectionSubmission[] = useMemo(
    () => snapshot.roomInspections ?? [],
    [snapshot.roomInspections]
  );
  const pendingInspections = useMemo(
    () => inspections.filter((r) => r.status === 'pending_approval'),
    [inspections]
  );

  const [mode, setMode] = useState<RoomMode>(() =>
    canRoomLeader && pendingInspections.length > 0
      ? 'approval'
      : canRoom
        ? 'form'
        : 'report'
  );

  useEffect(() => {
    if (mode === 'form' && !canRoom) setMode('report');
    else if (mode === 'approval' && !canRoomLeader) setMode(canRoom ? 'form' : 'report');
    else if (mode === 'settings' && !canSettings) setMode(canRoom ? 'form' : 'report');
  }, [canRoom, canRoomLeader, canSettings, mode]);

  // Form State
  const [roomNumber, setRoomNumber] = useState('');
  const [drafts, setDrafts] = useState<Record<string, RoomAnswerDraft>>({});
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [photoFileName, setPhotoFileName] = useState<string>('');
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  // Approval State
  const [approvalExpandedId, setApprovalExpandedId] = useState<string | null>(
    null
  );
  const [leaderNoteById, setLeaderNoteById] = useState<Record<string, string>>(
    {}
  );
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);

  // Report State
  const [filterStart, setFilterStart] = useState<string>('');
  const [filterEnd, setFilterEnd] = useState<string>('');
  const [filterRoom, setFilterRoom] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<
    'all' | 'pending_approval' | 'approved'
  >('all');
  const [reportExpandedId, setReportExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Settings State
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionInitialQ, setNewSectionInitialQ] = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [expandedSettingSectionId, setExpandedSettingSectionId] = useState<
    string | null
  >(null);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editSectionTitle, setEditSectionTitle] = useState('');
  const [confirmDeleteSectionId, setConfirmDeleteSectionId] = useState<
    string | null
  >(null);
  const [newQuestionBySection, setNewQuestionBySection] = useState<
    Record<string, string>
  >({});
  const [editingQuestion, setEditingQuestion] = useState<{
    sectionId: string;
    questionId: string;
    label: string;
  } | null>(null);
  const [settingsBusyId, setSettingsBusyId] = useState<string | null>(null);

  const loggedInName =
    user?.name?.trim() || user?.username?.trim() || 'User Login';

  const totalQuestions = useMemo(
    () => sections.reduce((sum, sec) => sum + sec.questions.length, 0),
    [sections]
  );

  const answeredStats = useMemo(() => {
    let yes = 0;
    let no = 0;
    let missingRemark = 0;
    for (const sec of sections) {
      for (const q of sec.questions) {
        const d = drafts[q.id];
        if (d?.status === 'yes') yes += 1;
        else if (d?.status === 'no') {
          no += 1;
          if (!d.remark.trim()) missingRemark += 1;
        }
      }
    }
    return { yes, no, answered: yes + no, missingRemark };
  }, [drafts, sections]);

  const handleSetStatus = (questionId: string, status: 'yes' | 'no') => {
    setFormError(null);
    setDrafts((prev) => ({
      ...prev,
      [questionId]: {
        status,
        remark: prev[questionId]?.remark ?? '',
      },
    }));
  };

  const handleSetRemark = (questionId: string, remark: string) => {
    setFormError(null);
    setDrafts((prev) => ({
      ...prev,
      [questionId]: {
        status: prev[questionId]?.status ?? null,
        remark,
      },
    }));
  };

  const handleMarkAllYes = () => {
    const next: Record<string, RoomAnswerDraft> = {};
    for (const sec of sections) {
      for (const q of sec.questions) {
        next[q.id] = {
          status: 'yes',
          remark: drafts[q.id]?.remark ?? '',
        };
      }
    }
    setDrafts(next);
    setFormError(null);
  };

  const handleResetForm = () => {
    setRoomNumber('');
    setDrafts({});
    setPhotoDataUrl('');
    setPhotoFileName('');
    setFormError(null);
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressingPhoto(true);
    setFormError(null);
    try {
      const dataUrl = await compressHkPhotoToDataUrl(file);
      setPhotoDataUrl(dataUrl);
      setPhotoFileName(file.name || 'room-inspection.jpg');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal memproses foto.'
      );
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleSubmitInspection = async () => {
    setFormError(null);
    setSubmittedNotice(null);
    onError(null);

    const cleanRoom = roomNumber.trim();
    if (!cleanRoom) {
      setFormError('Nomor kamar wajib diisi.');
      return;
    }

    const answersPayload: Record<string, { status: 'yes' | 'no'; remark?: string }> = {};
    const missingItems: string[] = [];
    const missingRemarks: string[] = [];

    for (const sec of sections) {
      for (const q of sec.questions) {
        const d = drafts[q.id];
        if (!d || (d.status !== 'yes' && d.status !== 'no')) {
          missingItems.push(`${sec.title}: ${q.label}`);
          continue;
        }
        const remark = d.remark.trim();
        if (d.status === 'no' && !remark) {
          missingRemarks.push(`${sec.title}: ${q.label}`);
          continue;
        }
        answersPayload[q.id] = {
          status: d.status,
          ...(remark ? { remark } : {}),
        };
      }
    }

    if (missingItems.length > 0) {
      setFormError(
        `${missingItems.length} item belum dipilih Centang (✓) atau No (-). Contoh: "${missingItems[0]}".`
      );
      return;
    }
    if (missingRemarks.length > 0) {
      setFormError(
        `Remark wajib diisi untuk ${missingRemarks.length} item berstatus No (-). Contoh: "${missingRemarks[0]}".`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitHkRoomInspection({
        roomNumber: cleanRoom,
        answers: answersPayload,
        ...(photoDataUrl ? { photoDataUrl, photoFileName } : {}),
      });
      onSnapshotUpdate(res.state);
      const msg = `Room Inspection kamar ${res.inspection.roomNumber} berhasil disubmit (${res.inspection.submittedTimeWita}) dan menunggu approval HK Leader.`;
      setSubmittedNotice(msg);
      onNotify(msg);
      handleResetForm();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan Room Inspection.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Approval handlers
  const handleApprove = async (item: HkRoomInspectionSubmission) => {
    setApprovalBusyId(item.id);
    onError(null);
    try {
      const res = await approveHkRoomInspection(
        item.id,
        (leaderNoteById[item.id] || '').trim() || undefined
      );
      onSnapshotUpdate(res.state);
      onNotify(
        `Room Inspection kamar ${item.roomNumber} telah di-Approve oleh ${res.inspection.approvedByName}.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal menyetujui Room Inspection.'
      );
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleReopen = async (item: HkRoomInspectionSubmission) => {
    setApprovalBusyId(item.id);
    onError(null);
    try {
      const res = await reopenHkRoomInspection(item.id);
      onSnapshotUpdate(res.state);
      onNotify(
        `Room Inspection kamar ${item.roomNumber} dikembalikan ke Pending Approval.`
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal membuka kembali Room Inspection.'
      );
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleDeleteInspection = async (item: HkRoomInspectionSubmission) => {
    setDeletingId(item.id);
    onError(null);
    try {
      const res = await deleteHkRoomInspection(item.id);
      onSnapshotUpdate(res.state);
      onNotify(`Data Room Inspection kamar ${item.roomNumber} dihapus.`);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal menghapus Room Inspection.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  // Filtered reports
  const filteredInspections = useMemo(() => {
    const qRoom = filterRoom.trim().toLowerCase();
    return inspections.filter((item) => {
      if (filterStart && item.reportDate < filterStart) return false;
      if (filterEnd && item.reportDate > filterEnd) return false;
      if (filterStatus !== 'all' && item.status !== filterStatus) return false;
      if (
        qRoom &&
        !item.roomNumber.toLowerCase().includes(qRoom) &&
        !item.checkedByName.toLowerCase().includes(qRoom)
      ) {
        return false;
      }
      return true;
    });
  }, [filterEnd, filterRoom, filterStart, filterStatus, inspections]);

  const reportStats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let totalNo = 0;
    for (const r of filteredInspections) {
      if (r.status === 'approved') approved += 1;
      else pending += 1;
      totalNo += r.noCount || 0;
    }
    return { total: filteredInspections.length, pending, approved, totalNo };
  }, [filteredInspections]);

  const buildReportExportPayload = useCallback((): ReportExportPayload => {
    const summaryRows: (string | number)[][] = filteredInspections.map((r) => [
      r.reportDate,
      r.submittedTimeWita,
      r.roomNumber,
      r.checkedByName,
      r.yesCount,
      r.noCount,
      r.status === 'approved' ? 'Approved' : 'Pending Approval',
      r.approvedDate ? `${r.approvedDate} ${r.approvedTimeWita || ''}` : '-',
      r.approvedByName || '-',
      r.leaderNote || '-',
      r.photoId ? 'Ada Foto' : '-',
    ]);

    const detailRows: (string | number)[][] = [];
    for (const r of filteredInspections) {
      const groups = groupAnswersBySection(r);
      for (const g of groups) {
        for (const it of g.items) {
          detailRows.push([
            r.reportDate,
            r.roomNumber,
            r.checkedByName,
            `${g.sectionNo}. ${g.sectionTitle}`,
            it.questionLabelSnapshot,
            it.status === 'yes' ? 'V' : '-',
            it.remark || '',
            r.status === 'approved' ? 'Approved' : 'Pending Approval',
            r.approvedByName || '-',
          ]);
        }
      }
    }

    const periodLabel =
      filterStart || filterEnd
        ? `${filterStart || '...'} s/d ${filterEnd || '...'}`
        : 'Semua Tanggal';

    return {
      title: 'ASTON INN MATARAM — Room Inspection Check List Report',
      subtitle: `Periode: ${periodLabel} · Total ${filteredInspections.length} Inspeksi`,
      fileBaseName: `HK_Room_Inspection_Report_${snapshot.todayDate}`,
      metaLines: [
        `Hotel: Aston Inn Mataram`,
        `Periode Filter: ${periodLabel}`,
        `Total Laporan: ${filteredInspections.length} (Approved: ${reportStats.approved}, Pending: ${reportStats.pending})`,
      ],
      summaryMetrics: [
        { label: 'Total Inspeksi', value: String(reportStats.total) },
        { label: 'Approved', value: String(reportStats.approved) },
        { label: 'Pending Approval', value: String(reportStats.pending) },
        { label: 'Temuan (No)', value: String(reportStats.totalNo) },
      ],
      pdfOrientation: 'portrait',
      sheets: [
        {
          name: 'Ringkasan',
          columns: [
            'Tanggal',
            'Jam Submit',
            'No. Kamar',
            'Checked By',
            'Centang',
            'No',
            'Status',
            'Approved Date',
            'Approved By',
            'Catatan Leader',
            'Foto',
          ],
          rows: summaryRows,
        },
        {
          name: 'Detail Checklist',
          columns: [
            'Tanggal',
            'No. Kamar',
            'Checked By',
            'Kategori',
            'Description',
            'Status',
            'Remarks',
            'Approval',
            'Approved By',
          ],
          rows: detailRows,
        },
      ],
      buildCustomPdf: (doc, autoTable) => {
        const list = filteredInspections;
        if (list.length === 0) {
          doc.setFontSize(12);
          doc.text('Tidak ada data Room Inspection untuk filter ini.', 14, 24);
          return;
        }
        list.forEach((rec, idx) => {
          if (idx > 0) doc.addPage();
          const pageWidth = doc.internal.pageSize.getWidth();
          doc.setTextColor(11, 27, 54);
          doc.setFontSize(15);
          doc.setFont('helvetica', 'bold');
          doc.text('ASTON INN MATARAM', pageWidth / 2, 16, { align: 'center' });
          doc.setFontSize(11);
          doc.text('Room Inspection Check List Report', pageWidth / 2, 22, {
            align: 'center',
          });

          doc.setFontSize(9.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(30, 41, 59);
          doc.text(
            `Date         : ${formatDateDisplay(rec.reportDate)} (${rec.submittedTimeWita})`,
            14,
            31
          );
          doc.text(`Room Number  : ${sanitizePdfText(rec.roomNumber)}`, 14, 36);
          doc.text(
            `Checked By   : ${sanitizePdfText(rec.checkedByName)}`,
            14,
            41
          );

          const bodyRows: RowInput[] = [];
          const groups = groupAnswersBySection(rec);
          for (const g of groups) {
            bodyRows.push([
              {
                content: sanitizePdfText(`${g.sectionNo}. ${g.sectionTitle}`),
                colSpan: 3,
                styles: {
                  fillColor: [219, 234, 254],
                  textColor: [11, 27, 54],
                  fontStyle: 'bold',
                },
              },
            ]);
            for (const it of g.items) {
              bodyRows.push([
                sanitizePdfText(it.questionLabelSnapshot),
                {
                  content: it.status === 'yes' ? 'V' : '-',
                  styles: {
                    halign: 'center',
                    fontStyle: 'bold',
                    textColor:
                      it.status === 'yes' ? [22, 101, 52] : [185, 28, 28],
                  },
                },
                sanitizePdfText(it.remark || ''),
              ]);
            }
          }

          autoTable(doc, {
            startY: 46,
            head: [['Description', 'Status (V / -)', 'Remarks']],
            body: bodyRows,
            theme: 'grid',
            styles: {
              fontSize: 8.2,
              cellPadding: 2,
              lineColor: [100, 116, 139],
              lineWidth: 0.2,
            },
            headStyles: {
              fillColor: [11, 27, 54],
              textColor: [231, 198, 117],
              halign: 'left',
              fontStyle: 'bold',
            },
            columnStyles: {
              0: { cellWidth: 92 },
              1: { cellWidth: 26, halign: 'center' },
              2: { cellWidth: 'auto' },
            },
            margin: { left: 14, right: 14, bottom: 20 },
          });

          const finalY =
            (doc as unknown as { lastAutoTable?: { finalY?: number } })
              .lastAutoTable?.finalY ?? 220;
          const footerY = Math.min(finalY + 8, 268);
          doc.setFontSize(9.5);
          doc.setFont('helvetica', 'bold');
          doc.setTextColor(11, 27, 54);
          doc.text(
            `Approved Date : ${rec.approvedDate ? `${formatDateDisplay(rec.approvedDate)} (${rec.approvedTimeWita || ''})` : 'Pending Approval'}`,
            14,
            footerY
          );
          doc.text(
            `Approved By   : ${sanitizePdfText(rec.approvedByName || '-')}`,
            14,
            footerY + 5.5
          );
          if (rec.leaderNote) {
            doc.setFont('helvetica', 'normal');
            doc.text(
              `Leader Note   : ${sanitizePdfText(rec.leaderNote)}`,
              14,
              footerY + 11
            );
          }
          if (rec.photoId) {
            doc.setFont('helvetica', 'italic');
            doc.text(
              `Lampiran Foto : Tersedia di sistem (${rec.photoFileName || rec.photoId})`,
              14,
              footerY + (rec.leaderNote ? 16.5 : 11)
            );
          }
        });
      },
    };
  }, [
    filterEnd,
    filterStart,
    filteredInspections,
    reportStats.approved,
    reportStats.pending,
    reportStats.total,
    reportStats.totalNo,
    snapshot.todayDate,
  ]);

  // Settings Handlers
  const handleAddSection = async () => {
    if (!newSectionTitle.trim()) return;
    setAddingSection(true);
    onError(null);
    try {
      const res = await createHkRoomSection({
        title: newSectionTitle.trim(),
        initialQuestionLabel: newSectionInitialQ.trim() || undefined,
      });
      onSnapshotUpdate(res.state);
      setNewSectionTitle('');
      setNewSectionInitialQ('');
      setExpandedSettingSectionId(res.section.id);
      onNotify(`Kategori "${res.section.title}" ditambahkan.`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal menambah kategori.'
      );
    } finally {
      setAddingSection(false);
    }
  };

  const handleMoveSection = async (
    sectionId: string,
    direction: 'up' | 'down'
  ) => {
    setSettingsBusyId(sectionId);
    onError(null);
    try {
      const res = await updateHkRoomSection(sectionId, { direction });
      onSnapshotUpdate(res.state);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal mengubah urutan kategori.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleSaveSectionTitle = async (sectionId: string) => {
    if (!editSectionTitle.trim()) return;
    setSettingsBusyId(sectionId);
    onError(null);
    try {
      const res = await updateHkRoomSection(sectionId, {
        title: editSectionTitle.trim(),
      });
      onSnapshotUpdate(res.state);
      setEditingSectionId(null);
      onNotify(`Kategori diperbarui menjadi "${res.section.title}".`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal memperbarui kategori.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    setSettingsBusyId(sectionId);
    onError(null);
    try {
      const res = await deleteHkRoomSection(sectionId);
      onSnapshotUpdate(res.state);
      setConfirmDeleteSectionId(null);
      onNotify('Kategori Room Inspection dihapus.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal menghapus kategori.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleAddQuestion = async (sectionId: string) => {
    const label = (newQuestionBySection[sectionId] || '').trim();
    if (!label) return;
    setSettingsBusyId(sectionId);
    onError(null);
    try {
      const res = await createHkRoomQuestion(sectionId, { label });
      onSnapshotUpdate(res.state);
      setNewQuestionBySection((prev) => ({ ...prev, [sectionId]: '' }));
      onNotify(`Pertanyaan "${res.question.label}" ditambahkan.`);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal menambah pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleSaveQuestionEdit = async () => {
    if (!editingQuestion || !editingQuestion.label.trim()) return;
    setSettingsBusyId(editingQuestion.questionId);
    onError(null);
    try {
      const res = await updateHkRoomQuestion(
        editingQuestion.sectionId,
        editingQuestion.questionId,
        { label: editingQuestion.label.trim() }
      );
      onSnapshotUpdate(res.state);
      setEditingQuestion(null);
      onNotify('Pertanyaan Room Inspection diperbarui.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal memperbarui pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleMoveQuestion = async (
    sectionId: string,
    questionId: string,
    direction: 'up' | 'down'
  ) => {
    setSettingsBusyId(questionId);
    onError(null);
    try {
      const res = await moveHkRoomQuestion(sectionId, questionId, direction);
      onSnapshotUpdate(res.state);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Gagal mengubah urutan pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const handleDeleteQuestion = async (
    sectionId: string,
    questionId: string
  ) => {
    setSettingsBusyId(questionId);
    onError(null);
    try {
      const res = await deleteHkRoomQuestion(sectionId, questionId);
      onSnapshotUpdate(res.state);
      onNotify('Pertanyaan dihapus.');
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Gagal menghapus pertanyaan.'
      );
    } finally {
      setSettingsBusyId(null);
    }
  };

  const renderChecklistDetailCard = (
    item: HkRoomInspectionSubmission,
    footerExtra?: React.ReactNode
  ) => {
    const groups = groupAnswersBySection(item);
    return (
      <div className="bg-white text-slate-900 rounded-xl border border-slate-300 overflow-hidden shadow-inner">
        <div className="px-4 py-4 border-b border-slate-300 text-center bg-slate-50">
          <p className="text-base font-extrabold tracking-wide text-[#0B1B36]">
            ASTON <span className="font-normal text-slate-500">INN</span>
          </p>
          <p className="text-[10px] tracking-[0.22em] text-slate-500 uppercase">
            MATARAM
          </p>
          <p className="text-xs font-bold text-slate-900 mt-1">
            Room Inspection Check List Report
          </p>
        </div>

        <div className="px-4 py-3 text-xs border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div>
            <span className="font-bold text-slate-700">Date: </span>
            <span>
              {formatDateDisplay(item.reportDate)} ({item.submittedTimeWita})
            </span>
          </div>
          <div>
            <span className="font-bold text-slate-700">Room Number: </span>
            <span className="font-bold text-[#0B1B36]">{item.roomNumber}</span>
          </div>
          <div>
            <span className="font-bold text-slate-700">Checked By: </span>
            <span>{item.checkedByName}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#DCE8F7] text-[#0B1B36] border-b border-slate-300">
                <th className="text-left px-3 py-2 font-bold border-r border-slate-300 w-1/2">
                  Description
                </th>
                <th className="text-center px-2 py-2 font-bold border-r border-slate-300 w-24">
                  Status (✓ / -)
                </th>
                <th className="text-left px-3 py-2 font-bold">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <React.Fragment key={g.sectionId || g.sectionTitle}>
                  <tr className="bg-slate-100 border-b border-slate-300">
                    <td
                      colSpan={3}
                      className="px-3 py-1.5 font-bold text-[#0B1B36]"
                    >
                      {g.sectionNo}. {g.sectionTitle}
                    </td>
                  </tr>
                  {g.items.map((it) => (
                    <tr
                      key={`${item.id}-${it.questionId}`}
                      className={`border-b border-slate-200 ${
                        it.status === 'no' ? 'bg-red-50/70' : ''
                      }`}
                    >
                      <td className="px-3 py-1.5 border-r border-slate-200">
                        {it.questionLabelSnapshot}
                      </td>
                      <td className="px-2 py-1.5 text-center border-r border-slate-200 font-bold">
                        {it.status === 'yes' ? (
                          <span className="text-emerald-700">✓</span>
                        ) : (
                          <span className="text-red-700">- (No)</span>
                        )}
                      </td>
                      <td
                        className={`px-3 py-1.5 ${
                          it.status === 'no'
                            ? 'text-red-800 font-medium'
                            : 'text-slate-600'
                        }`}
                      >
                        {it.remark || ''}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {item.photoId && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-3">
            <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
              Foto Lampiran:
            </span>
            <HkPhotoThumb
              photoId={item.photoId}
              alt={`Foto Room ${item.roomNumber}`}
              onPreview={(src) =>
                onPreviewPhoto({
                  src,
                  caption: `Room Inspection · Kamar ${item.roomNumber} (${item.reportDate})`,
                })
              }
            />
          </div>
        )}

        <div className="px-4 py-3 border-t border-slate-300 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <p>
              <span className="font-bold text-slate-700">Approved Date: </span>
              <span>
                {item.approvedDate
                  ? `${formatDateDisplay(item.approvedDate)} (${item.approvedTimeWita || ''})`
                  : 'Menunggu Approval HK Leader'}
              </span>
            </p>
            <p>
              <span className="font-bold text-slate-700">Approved By: </span>
              <span>{item.approvedByName || '-'}</span>
            </p>
            {item.leaderNote && (
              <p className="text-slate-700">
                <span className="font-bold">Catatan Leader: </span>
                <span>{item.leaderNote}</span>
              </p>
            )}
          </div>
          {footerExtra}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Mode Header */}
      <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#D4A853]/15 border border-[#D4A853]/40 flex items-center justify-center">
              <BedDouble className="w-4.5 h-4.5 text-[#E7C675]" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Room Inspection Check List
              </h3>
              <p className="text-[11px] text-slate-300">
                {sections.length} kategori · {totalQuestions} item · Remark wajib bila No / tidak centang · Database tergabung dengan Google Sheet HK
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canRoom && (
              <button
                type="button"
                onClick={() => setMode('form')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'form'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
                }`}
              >
                <BedDouble className="w-3.5 h-3.5" />
                <span>Form Inspeksi</span>
              </button>
            )}
            {canRoomLeader && (
              <button
                type="button"
                onClick={() => setMode('approval')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'approval'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Approval Leader</span>
                {pendingInspections.length > 0 && (
                  <span
                    className={`min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold inline-flex items-center justify-center ${
                      mode === 'approval'
                        ? 'bg-[#081428] text-[#E7C675]'
                        : 'bg-amber-400 text-[#081428]'
                    }`}
                  >
                    {pendingInspections.length}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode('report')}
              className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                mode === 'report'
                  ? 'bg-[#D4A853] text-[#081428]'
                  : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Laporan</span>
            </button>
            {canSettings && (
              <button
                type="button"
                onClick={() => setMode('settings')}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mode === 'settings'
                    ? 'bg-[#D4A853] text-[#081428]'
                    : 'bg-[#132B52] text-slate-200 border border-[#254578] hover:bg-[#193768]'
                }`}
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Pengaturan Pertanyaan</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* MODE 1: FORM INSPEKSI                                                */}
      {/* ==================================================================== */}
      {mode === 'form' && canRoom && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
          {submittedNotice && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-emerald-100 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{submittedNotice}</span>
              </span>
              <button
                type="button"
                onClick={() => setSubmittedNotice(null)}
                className="text-emerald-200 hover:text-white font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Header Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#0B1B36] border border-[#254578] rounded-xl p-3.5">
            <div>
              <label
                htmlFor="room-number-input"
                className="block text-[11px] font-bold uppercase tracking-wider text-[#E7C675] mb-1"
              >
                Room Number *
              </label>
              <input
                id="room-number-input"
                type="text"
                value={roomNumber}
                onChange={(e) => {
                  setRoomNumber(e.target.value);
                  setFormError(null);
                }}
                placeholder="Contoh: 302"
                maxLength={30}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#132B52] border border-[#2D5087] text-sm font-bold text-white placeholder-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Checked By (Otomatis)
              </p>
              <div className="min-h-[40px] px-3 rounded-xl bg-[#0E2242] border border-[#1E3A63] text-sm text-slate-100 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#E7C675] shrink-0" />
                <span className="truncate font-semibold">{loggedInName}</span>
              </div>
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Date &amp; Time (Otomatis Submit)
              </p>
              <div className="min-h-[40px] px-3 rounded-xl bg-[#0E2242] border border-[#1E3A63] text-xs text-slate-200 flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-300 shrink-0" />
                <span>
                  {snapshot.todayDate} · WITA (jam submit)
                </span>
              </div>
            </div>
          </div>

          {/* Progress & Quick Fill */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 font-semibold tabular-nums">
                Terisi: {answeredStats.answered}/{totalQuestions}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-semibold tabular-nums">
                ✓ Yes: {answeredStats.yes}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 font-semibold tabular-nums">
                - No: {answeredStats.no}
              </span>
              {answeredStats.missingRemark > 0 && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-200 font-semibold tabular-nums">
                  Remark wajib kosong: {answeredStats.missingRemark}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleMarkAllYes}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-400/40 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Centang Semua (✓)</span>
              </button>
              <button
                type="button"
                onClick={handleResetForm}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Checklist Sections */}
          <div className="space-y-3">
            {sections.map((sec) => (
              <div
                key={sec.id}
                className="rounded-xl border border-[#254578] bg-[#0B1B36] overflow-hidden"
              >
                <div className="px-3.5 py-2.5 bg-[#132B52] border-b border-[#254578] flex items-center justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-bold text-[#E7C675]">
                    {sec.no}. {sec.title}
                  </h4>
                  <span className="text-[11px] text-slate-300 tabular-nums">
                    {sec.questions.length} item
                  </span>
                </div>
                <div className="divide-y divide-[#1E3A63]">
                  {sec.questions.map((q) => {
                    const d = drafts[q.id];
                    const status = d?.status ?? null;
                    const remark = d?.remark ?? '';
                    const isNoMissingRemark =
                      status === 'no' && !remark.trim();
                    return (
                      <div
                        key={q.id}
                        className={`p-3 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-start ${
                          isNoMissingRemark ? 'bg-red-500/10' : ''
                        }`}
                      >
                        <div className="md:col-span-5 text-xs sm:text-sm text-slate-100 leading-snug pt-1">
                          {q.label}
                        </div>

                        <div className="md:col-span-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSetStatus(q.id, 'yes')}
                            className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              status === 'yes'
                                ? 'bg-emerald-500 border-emerald-400 text-[#081428]'
                                : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>✓</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetStatus(q.id, 'no')}
                            className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                              status === 'no'
                                ? 'bg-red-500 border-red-400 text-white'
                                : 'bg-[#132B52] border-[#254578] text-slate-200 hover:bg-[#193768]'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>No</span>
                          </button>
                        </div>

                        <div className="md:col-span-4">
                          <input
                            type="text"
                            value={remark}
                            onChange={(e) =>
                              handleSetRemark(q.id, e.target.value)
                            }
                            placeholder={
                              status === 'no'
                                ? 'WAJIB diisi karena status No...'
                                : 'Remarks (opsional)...'
                            }
                            maxLength={400}
                            className={`w-full min-h-[38px] px-3 rounded-xl text-xs text-white placeholder-slate-400 focus:outline-none ${
                              isNoMissingRemark
                                ? 'bg-red-950/50 border border-red-400 focus:border-red-300'
                                : 'bg-[#132B52] border border-[#254578] focus:border-[#D4A853]'
                            }`}
                          />
                          {isNoMissingRemark && (
                            <p className="text-[10px] text-red-300 font-semibold mt-1">
                              Wajib diisi saat status No / tidak centang.
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Optional Photo Upload at the Bottom */}
          <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#E7C675]" />
                  <span>Upload Foto (Opsional)</span>
                </h4>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Tambahkan dokumentasi foto kamar bila diperlukan. Foto otomatis disinkronkan ke Google Drive HK.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#132B52] hover:bg-[#193768] border border-[#254578] text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer">
                  {compressingPhoto ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#E7C675]" />
                  ) : (
                    <Camera className="w-4 h-4 text-[#E7C675]" />
                  )}
                  <span>{photoDataUrl ? 'Ganti Foto' : 'Pilih / Ambil Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePickPhoto}
                    className="hidden"
                    disabled={compressingPhoto}
                  />
                </label>
                {photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoDataUrl('');
                      setPhotoFileName('');
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/40 text-red-200 text-xs font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            {photoDataUrl && (
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    onPreviewPhoto({
                      src: photoDataUrl,
                      caption: `Lampiran Room Inspection ${roomNumber || ''}`,
                    })
                  }
                  className="rounded-xl overflow-hidden border border-[#254578] hover:border-[#D4A853] cursor-pointer"
                >
                  <img
                    src={photoDataUrl}
                    alt="Preview lampiran kamar"
                    className="h-24 w-24 object-cover"
                  />
                </button>
                <div className="text-xs text-slate-300">
                  <p className="font-semibold text-white truncate max-w-[220px]">
                    {photoFileName || 'room-inspection.jpg'}
                  </p>
                  <p className="text-[11px] text-emerald-300 mt-0.5">
                    Siap diunggah saat submit
                  </p>
                </div>
              </div>
            )}
          </div>

          {formError && (
            <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-100 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSubmitInspection()}
              disabled={submitting || compressingPhoto}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? 'Mengirim...'
                  : 'Submit Room Inspection'}
              </span>
            </button>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* MODE 2: APPROVAL HK LEADER                                           */}
      {/* ==================================================================== */}
      {mode === 'approval' && canRoomLeader && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-white">
                Antrean Approval HK Leader ({pendingInspections.length})
              </h4>
              <p className="text-xs text-slate-300">
                Tinjau hasil Room Inspection, catatan remark untuk item No, dan foto lampiran sebelum menyetujui.
              </p>
            </div>
          </div>

          {pendingInspections.length === 0 ? (
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-8 text-center text-xs text-slate-300">
              Tidak ada Room Inspection yang menunggu approval saat ini.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingInspections.map((item) => {
                const expanded = approvalExpandedId === item.id;
                const busy = approvalBusyId === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-amber-400/40 bg-[#0B1B36] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setApprovalExpandedId(expanded ? null : item.id)
                      }
                      className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#132B52]/60 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="px-2.5 py-1 rounded-lg bg-[#D4A853]/20 border border-[#D4A853]/40 text-[#E7C675] font-extrabold text-sm tabular-nums">
                          {item.roomNumber}
                        </div>
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-white">
                            Kamar {item.roomNumber} · {item.checkedByName}
                          </p>
                          <p className="text-[11px] text-slate-300">
                            {item.reportDate} · {item.submittedTimeWita} · ✓{' '}
                            {item.yesCount} · No {item.noCount}
                            {item.photoId ? ' · Ada Foto' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold">
                          Pending Approval
                        </span>
                        {expanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-300" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-300" />
                        )}
                      </div>
                    </button>

                    {expanded && (
                      <div className="p-4 border-t border-[#1E3A63] space-y-3">
                        {renderChecklistDetailCard(item)}

                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            value={leaderNoteById[item.id] ?? ''}
                            onChange={(e) =>
                              setLeaderNoteById((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            placeholder="Catatan HK Leader (opsional)..."
                            maxLength={400}
                            className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#D4A853]"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApprove(item)}
                            className="min-h-[40px] px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-4 h-4" />
                            )}
                            <span>Approve</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* MODE 3: LAPORAN & EXPORT PDF / EXCEL / PRINT                         */}
      {/* ==================================================================== */}
      {mode === 'report' && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-[#0B1B36] border border-[#254578] rounded-xl p-3.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Dari Tanggal
              </label>
              <input
                type="date"
                value={filterStart}
                onChange={(e) => setFilterStart(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Sampai Tanggal
              </label>
              <input
                type="date"
                value={filterEnd}
                onChange={(e) => setFilterEnd(e.target.value)}
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Status Approval
              </label>
              <select
                value={filterStatus}
                onChange={(e) =>
                  setFilterStatus(
                    e.target.value as 'all' | 'pending_approval' | 'approved'
                  )
                }
                className="w-full min-h-[38px] px-2.5 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white focus:outline-none focus:border-[#D4A853]"
              >
                <option value="all">Semua Status</option>
                <option value="pending_approval">Pending Approval</option>
                <option value="approved">Approved</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                Cari No. Kamar / Nama Petugas
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={filterRoom}
                  onChange={(e) => setFilterRoom(e.target.value)}
                  placeholder="Contoh: 302 atau nama staf..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#D4A853]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-[#132B52] border border-[#254578] text-slate-200 font-semibold">
                Total: {reportStats.total}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-semibold">
                Approved: {reportStats.approved}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 font-semibold">
                Pending: {reportStats.pending}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-red-500/15 border border-red-400/30 text-red-200 font-semibold">
                Temuan No: {reportStats.totalNo}
              </span>
            </div>

            <ReportExportActions
              buildExportPayload={buildReportExportPayload}
              printJobTitle={`Room Inspection Report ${snapshot.todayDate}`}
              disabled={filteredInspections.length === 0}
              disabledReason="Belum ada data Room Inspection untuk diekspor."
            />
          </div>

          {filteredInspections.length === 0 ? (
            <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-8 text-center text-xs text-slate-300">
              Belum ada laporan Room Inspection yang sesuai filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredInspections.map((item) => {
                const expanded = reportExpandedId === item.id;
                const canDelete =
                  canRoomLeader ||
                  canSettings ||
                  (item.status !== 'approved' &&
                    item.checkedByKey.toLowerCase() ===
                      currentActorKey.toLowerCase());
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#254578] bg-[#0B1B36] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setReportExpandedId(expanded ? null : item.id)
                      }
                      className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#132B52]/60 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="px-2.5 py-1 rounded-lg bg-[#D4A853]/20 border border-[#D4A853]/40 text-[#E7C675] font-extrabold text-sm tabular-nums">
                          {item.roomNumber}
                        </div>
                        <div>
                          <p className="text-xs sm:text-sm font-bold text-white">
                            Kamar {item.roomNumber} · {item.checkedByName}
                          </p>
                          <p className="text-[11px] text-slate-300">
                            {item.reportDate} · {item.submittedTimeWita} · ✓{' '}
                            {item.yesCount} · No {item.noCount}
                            {item.approvedByName
                              ? ` · Approved: ${item.approvedByName}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                            item.status === 'approved'
                              ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                              : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          }`}
                        >
                          {item.status === 'approved'
                            ? 'Approved'
                            : 'Pending Approval'}
                        </span>
                        {expanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-300" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-300" />
                        )}
                      </div>
                    </button>

                    {expanded && (
                      <div className="p-4 border-t border-[#1E3A63] space-y-3">
                        {renderChecklistDetailCard(
                          item,
                          <div className="flex items-center gap-2">
                            {canRoomLeader && item.status === 'pending_approval' && (
                              <button
                                type="button"
                                disabled={approvalBusyId === item.id}
                                onClick={() => void handleApprove(item)}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            )}
                            {canRoomLeader && item.status === 'approved' && (
                              <button
                                type="button"
                                disabled={approvalBusyId === item.id}
                                onClick={() => void handleReopen(item)}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Buka Kembali</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                disabled={deletingId === item.id}
                                onClick={() => void handleDeleteInspection(item)}
                                className="min-h-[34px] px-3 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================================================================== */}
      {/* MODE 4: PENGATURAN KATEGORI & PERTANYAAN                             */}
      {/* ==================================================================== */}
      {mode === 'settings' && canSettings && (
        <section className="bg-[#0E2242] border border-[#1E3A63] rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-white">
              Pengaturan Kategori &amp; Pertanyaan Room Inspection
            </h4>
            <p className="text-xs text-slate-300 mt-0.5">
              Tambah, ubah, urutkan, atau hapus kategori dan item checklist Room Inspection. Perubahan otomatis tersimpan ke Google Sheet HK (`HkRoomSections`).
            </p>
          </div>

          {/* Add New Section */}
          <div className="rounded-xl border border-[#254578] bg-[#0B1B36] p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-5">
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Nama Kategori Baru
              </label>
              <input
                type="text"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="Contoh: Mini Bar Check"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Pertanyaan Pertama (Opsional)
              </label>
              <input
                type="text"
                value={newSectionInitialQ}
                onChange={(e) => setNewSectionInitialQ(e.target.value)}
                placeholder="Contoh: Items stocked per standard"
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#D4A853]"
              />
            </div>
            <div className="md:col-span-2">
              <button
                type="button"
                disabled={!newSectionTitle.trim() || addingSection}
                onClick={() => void handleAddSection()}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
              >
                {addingSection ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>Tambah</span>
              </button>
            </div>
          </div>

          {/* Section List */}
          <div className="space-y-2.5">
            {sections.map((sec, sIdx) => {
              const expanded = expandedSettingSectionId === sec.id;
              const isEditing = editingSectionId === sec.id;
              return (
                <div
                  key={sec.id}
                  className="rounded-xl border border-[#254578] bg-[#0B1B36] overflow-hidden"
                >
                  <div className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-[#132B52]/70">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSettingSectionId(expanded ? null : sec.id)
                        }
                        className="text-left flex items-center gap-2 min-w-0 cursor-pointer"
                      >
                        {expanded ? (
                          <ChevronUp className="w-4 h-4 text-[#E7C675] shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-300 shrink-0" />
                        )}
                        <span className="text-xs font-bold text-[#E7C675] shrink-0">
                          {sec.no}.
                        </span>
                        {!isEditing && (
                          <span className="text-xs sm:text-sm font-bold text-white truncate">
                            {sec.title}
                          </span>
                        )}
                      </button>
                      {isEditing ? (
                        <div className="flex items-center gap-1.5 flex-1">
                          <input
                            type="text"
                            value={editSectionTitle}
                            onChange={(e) => setEditSectionTitle(e.target.value)}
                            className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#0B1B36] border border-[#D4A853] text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveSectionTitle(sec.id)}
                            className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500 text-[#081428] text-xs font-bold cursor-pointer"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingSectionId(null)}
                            className="min-h-[32px] px-2 rounded-lg bg-[#0B1B36] text-slate-300 text-xs cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-300 shrink-0">
                          ({sec.questions.length} item)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={sIdx === 0 || settingsBusyId === sec.id}
                        onClick={() => void handleMoveSection(sec.id, 'up')}
                        title="Naikkan urutan"
                        className="w-8 h-8 rounded-lg bg-[#0B1B36] border border-[#254578] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          sIdx === sections.length - 1 ||
                          settingsBusyId === sec.id
                        }
                        onClick={() => void handleMoveSection(sec.id, 'down')}
                        title="Turunkan urutan"
                        className="w-8 h-8 rounded-lg bg-[#0B1B36] border border-[#254578] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSectionId(sec.id);
                          setEditSectionTitle(sec.title);
                        }}
                        title="Ubah nama kategori"
                        className="w-8 h-8 rounded-lg bg-[#0B1B36] border border-[#254578] text-slate-200 hover:text-[#E7C675] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteSectionId === sec.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteSection(sec.id)}
                            className="h-8 px-2 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSectionId(null)}
                            className="h-8 px-2 rounded-lg bg-[#0B1B36] text-slate-300 text-[11px] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSectionId(sec.id)}
                          title="Hapus kategori"
                          className="w-8 h-8 rounded-lg bg-[#0B1B36] border border-[#254578] text-red-300 hover:bg-red-500/20 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {expanded && (
                    <div className="p-3.5 space-y-2.5 border-t border-[#1E3A63]">
                      <div className="space-y-1.5">
                        {sec.questions.map((q, qIdx) => {
                          const isEditQ =
                            editingQuestion?.sectionId === sec.id &&
                            editingQuestion?.questionId === q.id;
                          return (
                            <div
                              key={q.id}
                              className="px-3 py-2 rounded-xl bg-[#0E2242] border border-[#1E3A63] flex flex-wrap items-center justify-between gap-2"
                            >
                              {isEditQ ? (
                                <div className="flex items-center gap-2 flex-1">
                                  <input
                                    type="text"
                                    value={editingQuestion.label}
                                    onChange={(e) =>
                                      setEditingQuestion({
                                        ...editingQuestion,
                                        label: e.target.value,
                                      })
                                    }
                                    className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-[#0B1B36] border border-[#D4A853] text-xs text-white focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSaveQuestionEdit()
                                    }
                                    className="min-h-[34px] px-3 rounded-lg bg-emerald-500 text-[#081428] text-xs font-bold cursor-pointer"
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingQuestion(null)}
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#132B52] text-slate-300 text-xs cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <p className="text-xs text-slate-100 flex-1 min-w-0">
                                    <span className="text-slate-400 mr-1.5 tabular-nums">
                                      {qIdx + 1}.
                                    </span>
                                    {q.label}
                                  </p>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      disabled={
                                        qIdx === 0 || settingsBusyId === q.id
                                      }
                                      onClick={() =>
                                        void handleMoveQuestion(
                                          sec.id,
                                          q.id,
                                          'up'
                                        )
                                      }
                                      className="w-7 h-7 rounded-lg bg-[#132B52] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                                    >
                                      <ArrowUp className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        qIdx === sec.questions.length - 1 ||
                                        settingsBusyId === q.id
                                      }
                                      onClick={() =>
                                        void handleMoveQuestion(
                                          sec.id,
                                          q.id,
                                          'down'
                                        )
                                      }
                                      className="w-7 h-7 rounded-lg bg-[#132B52] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                                    >
                                      <ArrowDown className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingQuestion({
                                          sectionId: sec.id,
                                          questionId: q.id,
                                          label: q.label,
                                        })
                                      }
                                      className="w-7 h-7 rounded-lg bg-[#132B52] text-slate-200 hover:text-[#E7C675] inline-flex items-center justify-center cursor-pointer"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        sec.questions.length <= 1 ||
                                        settingsBusyId === q.id
                                      }
                                      onClick={() =>
                                        void handleDeleteQuestion(sec.id, q.id)
                                      }
                                      className="w-7 h-7 rounded-lg bg-[#132B52] text-red-300 hover:bg-red-500/20 inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        <input
                          type="text"
                          value={newQuestionBySection[sec.id] || ''}
                          onChange={(e) =>
                            setNewQuestionBySection((prev) => ({
                              ...prev,
                              [sec.id]: e.target.value,
                            }))
                          }
                          placeholder="Tambah item pertanyaan baru..."
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#132B52] border border-[#254578] text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#D4A853]"
                        />
                        <button
                          type="button"
                          disabled={
                            !(newQuestionBySection[sec.id] || '').trim() ||
                            settingsBusyId === sec.id
                          }
                          onClick={() => void handleAddQuestion(sec.id)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#D4A853] hover:bg-[#E2BA6A] text-[#081428] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Tambah Item</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
