import type { HrPermitRecord, HrPermitStatus } from '../services/hrClient';

function formatReadableDate(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr || '-';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const months = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return `${String(d).padStart(2, '0')} ${months[dt.getUTCMonth()] || ''} ${y}`;
}

function permitStatusLabel(status: HrPermitStatus): string {
  switch (status) {
    case 'pending_dept':
      return 'Menunggu Dept Head';
    case 'pending_hr':
      return 'Menunggu HR';
    case 'pending_security':
      return 'Menunggu Security';
    case 'approved':
      return 'Disetujui Lengkap';
    case 'rejected':
      return 'Ditolak';
    default:
      return status;
  }
}

function stageDisplay(entry: HrPermitRecord['deptApproval']): {
  badge: string;
  color: [number, number, number];
  name: string;
  time: string;
} {
  if (entry.status === 'approved') {
    return {
      badge: 'APPROVED',
      color: [4, 120, 87],
      name: entry.decidedByName || '-',
      time: entry.decidedTimeWita || '',
    };
  }
  if (entry.status === 'rejected') {
    return {
      badge: 'REJECTED',
      color: [190, 18, 60],
      name: entry.decidedByName || '-',
      time: entry.decidedTimeWita || '',
    };
  }
  return {
    badge: 'Menunggu approval',
    color: [148, 163, 184],
    name: '',
    time: '',
  };
}

export async function downloadHrPermitPdf(permit: HrPermitRecord): Promise<void> {
  const { jsPDF } = await import('jspdf');
  // Exact A5 Landscape: 210mm x 148mm
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a5',
  });

  const pageW = 210;
  const pageH = 148;
  const margin = 8;
  const innerX = margin + 5;
  const innerW = pageW - (margin + 5) * 2;

  // Outer card border
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, margin, pageW - margin * 2, pageH - margin * 2, 2.5, 2.5);

  // Header brand (left)
  let y = margin + 10;
  doc.setTextColor(44, 74, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('ASTON', innerX, y);
  const astonW = doc.getTextWidth('ASTON');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('INN', innerX + astonW + 1, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('M A T A R A M', innerX, y + 3.5);

  // Header title (right)
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('EMPLOYEE OFFICIAL PERMIT (EOP) FORM', innerX + innerW, y - 0.5, {
    align: 'right',
  });
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`No: ${permit.permitNumber}`, innerX + innerW, y + 3.8, {
    align: 'right',
  });

  // Navy divider
  y += 7;
  doc.setDrawColor(44, 74, 138);
  doc.setLineWidth(0.75);
  doc.line(innerX, y, innerX + innerW, y);

  // Meta row
  y += 6.5;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('To:', innerX, y);
  doc.setTextColor(15, 23, 42);
  doc.text('Security Post', innerX + 6.5, y);

  const dateText = formatReadableDate(permit.date);
  doc.setFont('helvetica', 'normal');
  doc.text(dateText, innerX + innerW, y, { align: 'right' });
  const dateW = doc.getTextWidth(dateText);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(71, 85, 105);
  doc.text('Date: ', innerX + innerW - dateW, y, { align: 'right' });

  // Authorization sentence
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(
    'The employee mentioned below is authorized by the Management to go out the hotel during office hours.',
    innerX,
    y
  );

  // 5-row bordered info table
  y += 3.5;
  const labelW = innerW * 0.32;
  const valW = innerW - labelW;
  const rows: Array<[string, string, boolean]> = [
    ['Name', permit.employeeName || '-', true],
    ['Position / Department', `${permit.position || '-'} / ${permit.department || '-'}`, false],
    ['Time Out', `${permit.timeOut || '-'} WITA`, false],
    ['Reason', permit.reason || '-', false],
    ['Duration Allowed', permit.durationAllowed || '-', true],
  ];

  doc.setLineWidth(0.28);
  doc.setDrawColor(51, 65, 85);
  for (const [label, value, boldVal] of rows) {
    const wrapped = doc.splitTextToSize(value, valW - 5) as string[];
    const rowH = Math.max(8, wrapped.length * 4 + 4);
    // Label cell fill
    doc.setFillColor(248, 250, 252);
    doc.rect(innerX, y, labelW, rowH, 'FD');
    // Value cell
    doc.rect(innerX + labelW, y, valW, rowH, 'S');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(label, innerX + 2.8, y + rowH / 2 + 1.2);

    doc.setFont('helvetica', boldVal ? 'bold' : 'normal');
    doc.setTextColor(15, 23, 42);
    const valStartY = y + rowH / 2 - ((wrapped.length - 1) * 4) / 2 + 1.2;
    doc.text(wrapped, innerX + labelW + 2.8, valStartY);

    y += rowH;
  }

  // 4-column signature strip
  y += 6;
  const boxH = 29;
  const colW = innerW / 4;
  const sigColumns: Array<{
    title: string;
    role: string;
    badge?: string;
    badgeColor?: [number, number, number];
    name: string;
    time: string;
    italic?: boolean;
  }> = [
    {
      title: 'Requested by',
      role: 'Employee',
      name: permit.employeeName || '-',
      time: permit.date || '',
    },
    (() => {
      const s = stageDisplay(permit.deptApproval);
      return {
        title: 'Approved by',
        role: 'Department Head',
        badge: s.badge,
        badgeColor: s.color,
        name: s.name,
        time: s.time,
        italic: permit.deptApproval.status === 'pending',
      };
    })(),
    (() => {
      const s = stageDisplay(permit.hrApproval);
      return {
        title: 'Acknowledge 1',
        role: 'HR Department',
        badge: s.badge,
        badgeColor: s.color,
        name: s.name,
        time: s.time,
        italic: permit.hrApproval.status === 'pending',
      };
    })(),
    (() => {
      const s = stageDisplay(permit.securityApproval);
      return {
        title: 'Acknowledge 2',
        role: 'Security',
        badge: s.badge,
        badgeColor: s.color,
        name: s.name,
        time: s.time,
        italic: permit.securityApproval.status === 'pending',
      };
    })(),
  ];

  doc.setDrawColor(51, 65, 85);
  doc.setLineWidth(0.28);
  sigColumns.forEach((col, i) => {
    const cx = innerX + colW * i;
    doc.rect(cx, y, colW, boxH, 'S');

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(col.title, cx + 2.5, y + 4.8);

    // Center content
    const centerX = cx + colW / 2;
    let cy = y + 12.5;
    if (col.badge) {
      doc.setFont('helvetica', col.italic ? 'italic' : 'bold');
      doc.setFontSize(col.italic ? 7 : 6.8);
      const [r, g, b] = col.badgeColor || [15, 23, 42];
      doc.setTextColor(r, g, b);
      doc.text(col.badge, centerX, cy, { align: 'center' });
      cy += 3.8;
    }
    if (col.name) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      const nameLines = doc.splitTextToSize(col.name, colW - 4) as string[];
      doc.text(nameLines.slice(0, 2), centerX, cy, { align: 'center' });
      cy += nameLines.slice(0, 2).length * 3.1;
    }
    if (col.time) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(col.time, centerX, cy + 0.5, { align: 'center' });
    }

    // Signature line + role label
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.22);
    doc.line(cx + 2.5, y + boxH - 6.2, cx + colW - 2.5, y + boxH - 6.2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(col.role, centerX, y + boxH - 2.4, { align: 'center' });
  });

  y += boxH;

  // Rejection note (if rejected)
  if (permit.status === 'rejected' && permit.rejectNote) {
    y += 3;
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(251, 113, 133);
    const noteLines = doc.splitTextToSize(
      `Catatan Penolakan: ${permit.rejectNote}`,
      innerW - 4
    ) as string[];
    const noteH = Math.max(6.5, noteLines.length * 3.4 + 2.5);
    doc.rect(innerX, y, innerW, noteH, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(159, 18, 57);
    doc.text(noteLines, innerX + 2, y + 4);
  }

  // Footer
  const footerY = pageH - margin - 4;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(innerX, footerY - 3, innerX + innerW, footerY - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(148, 163, 184);
  doc.text('Aston Inn Mataram · Human Resources Department', innerX, footerY);
  doc.text('Format: A5 Landscape (210 × 148 mm)', innerX + innerW, footerY, {
    align: 'right',
  });

  const safeNum = (permit.permitNumber || permit.id || 'EOP').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`${safeNum}.pdf`);
}

export async function downloadHrPermitExcel(
  selectedPermit: HrPermitRecord | null,
  permits: HrPermitRecord[],
  dateSuffix?: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  if (selectedPermit) {
    const formRows = [
      ['ASTON INN MATARAM', 'EMPLOYEE OFFICIAL PERMIT (EOP) FORM'],
      ['No. Permit', selectedPermit.permitNumber],
      ['To', 'Security Post'],
      ['Date', formatReadableDate(selectedPermit.date)],
      ['Status', permitStatusLabel(selectedPermit.status)],
      [],
      ['Name', selectedPermit.employeeName],
      ['Position / Department', `${selectedPermit.position} / ${selectedPermit.department}`],
      ['Time Out', `${selectedPermit.timeOut} WITA`],
      ['Reason', selectedPermit.reason],
      ['Duration Allowed', selectedPermit.durationAllowed],
      ['WA Pemohon', selectedPermit.requesterWhatsapp || '-'],
      [],
      ['Tahap Approval', 'Status', 'Oleh', 'Waktu (WITA)'],
      [
        'Requested by (Employee)',
        'SUBMITTED',
        selectedPermit.employeeName,
        selectedPermit.date,
      ],
      [
        'Approved by (Department Head)',
        selectedPermit.deptApproval.status.toUpperCase(),
        selectedPermit.deptApproval.decidedByName || '-',
        selectedPermit.deptApproval.decidedTimeWita || '-',
      ],
      [
        'Acknowledge 1 (HR Department)',
        selectedPermit.hrApproval.status.toUpperCase(),
        selectedPermit.hrApproval.decidedByName || '-',
        selectedPermit.hrApproval.decidedTimeWita || '-',
      ],
      [
        'Acknowledge 2 (Security)',
        selectedPermit.securityApproval.status.toUpperCase(),
        selectedPermit.securityApproval.decidedByName || '-',
        selectedPermit.securityApproval.decidedTimeWita || '-',
      ],
    ];
    if (selectedPermit.status === 'rejected' && selectedPermit.rejectNote) {
      formRows.push([], ['Catatan Penolakan', selectedPermit.rejectNote]);
    }
    const wsForm = XLSX.utils.aoa_to_sheet(formRows);
    wsForm['!cols'] = [{ wch: 30 }, { wch: 24 }, { wch: 24 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, wsForm, 'Form EOP');
  }

  const rekapRows = permits.map((p, idx) => ({
    No: idx + 1,
    'No. EOP': p.permitNumber,
    Tanggal: p.date,
    Nama: p.employeeName,
    Jabatan: p.position,
    Departemen: p.department,
    'Time Out (WITA)': p.timeOut,
    Durasi: p.durationAllowed,
    Alasan: p.reason,
    'WA Pemohon': p.requesterWhatsapp || '-',
    Status: permitStatusLabel(p.status),
    'Dept Head': p.deptApproval.decidedByName || '-',
    'Status Dept': p.deptApproval.status.toUpperCase(),
    'HR Dept': p.hrApproval.decidedByName || '-',
    'Status HR': p.hrApproval.status.toUpperCase(),
    Security: p.securityApproval.decidedByName || '-',
    'Status Security': p.securityApproval.status.toUpperCase(),
    'Catatan Penolakan': p.rejectNote || '',
  }));
  const wsRekap = XLSX.utils.json_to_sheet(
    rekapRows.length > 0
      ? rekapRows
      : [{ Info: 'Tidak ada data permit pada filter ini.' }]
  );
  wsRekap['!cols'] = [
    { wch: 5 },
    { wch: 18 },
    { wch: 12 },
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 28 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
    { wch: 14 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRekap, 'Rekap Permit');

  const safeSuffix = (dateSuffix || new Date().toISOString().slice(0, 10)).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  XLSX.writeFile(wb, `HR-Permit-EOP-${safeSuffix}.xlsx`);
}
