/**
 * ============================================================================
 * ASTON INN MATARAM — GOOGLE APPS SCRIPT PENYIMPANAN KHUSUS HR PERMIT (EOP)
 * ============================================================================
 * Spreadsheet khusus HR Permit (Employee Official Permit):
 * https://docs.google.com/spreadsheets/d/1aRfEHSxqVNqEhIS_RJJJet-vK3fcyx1bx1xQIokmJL4/edit?usp=sharing
 * Web App Deployment Aktif (/exec):
 * https://script.google.com/macros/s/AKfycbzfBy0UBwDJrn51obQdGIOrtuiPbb0JR5P1Wx3wEKX3KrvJGFTZLiNYmQ89LFQ-3dri/exec
 *
 * Cara Pasang (1 Google Spreadsheet khusus HR Permit):
 * 1. Buka Google Spreadsheet HR Permit di atas.
 * 2. Klik menu Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan di Code.gs, lalu tempel seluruh script ini dan simpan.
 * 4. Jika Anda memakai Secret Key di menu IT -> Database -> HR · Permit,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tanpa secret).
 * 5. Klik Deploy -> New deployment -> Type: Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) lalu tempel ke menu IT -> Database -> HR · Permit.
 */

const SCRIPT_SECRET = '';

const SHEET_SCHEMAS = {
  HrPermits: [
    'id', 'permitNumber', 'date', 'employeeName', 'position', 'department',
    'timeOut', 'reason', 'durationAllowed', 'requesterWhatsapp',
    'status', 'deptStatus', 'deptApprovedBy', 'deptApprovedAt',
    'hrStatus', 'hrApprovedBy', 'hrApprovedAt',
    'securityStatus', 'securityApprovedBy', 'securityApprovedAt',
    'rejectedStage', 'rejectedBy', 'rejectNote',
    'createdByName', 'createdAt', 'updatedAt', '_rawJson'
  ],
  HrPermitHistory: [
    'id', 'timestamp', 'action', 'summary',
    'actorName', 'actorDepartment', 'relatedId', '_rawJson'
  ],
  HrPermitMeta: [
    'id', 'updatedAt', 'totalPermits', 'pendingDeptCount',
    'pendingHrCount', 'pendingSecurityCount', 'approvedCount',
    'rejectedCount', 'totalHistory', '_rawJson'
  ]
};

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonOut({
      ok: true,
      app: 'HR_PERMIT',
      spreadsheetName: ss.getName(),
      message: 'Aston Inn Mataram HR Permit (EOP) Spreadsheet Web App aktif.'
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);

    if (SCRIPT_SECRET && String(req.secret || '') !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key Spreadsheet HR Permit tidak cocok.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureAllSheets(ss);

    const action = String(req.action || 'ping').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'HR_PERMIT',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const permits = Array.isArray(payload.permits) ? payload.permits : [];
      const history = Array.isArray(payload.history) ? payload.history : [];
      const permitCount = replaceAllRows(ss, 'HrPermits', permits, mapPermitRow);
      const historyCount = replaceAllRows(ss, 'HrPermitHistory', history, mapHistoryRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'HrPermitMeta', [payload.meta], mapMetaRow)
        : 0;
      return jsonOut({
        ok: true,
        app: 'HR_PERMIT',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          HrPermits: permitCount,
          HrPermitHistory: historyCount,
          HrPermitMeta: metaCount
        }
      });
    }

    if (action === 'delete_permit') {
      const targetId = String(payload.id || '').trim();
      const deleted = targetId ? deleteRowById(ss, 'HrPermits', targetId) : false;
      return jsonOut({
        ok: true,
        app: 'HR_PERMIT',
        spreadsheetName: ss.getName(),
        deleted: deleted
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      const metaList = readRowsAsObjects(ss, 'HrPermitMeta');
      return jsonOut({
        ok: true,
        app: 'HR_PERMIT',
        spreadsheetName: ss.getName(),
        payload: {
          permits: readRowsAsObjects(ss, 'HrPermits'),
          history: readRowsAsObjects(ss, 'HrPermitHistory'),
          meta: metaList.length > 0 ? metaList[0] : null
        }
      });
    }

    return jsonOut({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function mapPermitRow(item) {
  const dept = item.deptApproval || {};
  const hr = item.hrApproval || {};
  const sec = item.securityApproval || {};
  return [
    safeStr(item.id),
    safeStr(item.permitNumber),
    safeStr(item.date),
    safeStr(item.employeeName),
    safeStr(item.position),
    safeStr(item.department),
    safeStr(item.timeOut),
    safeStr(item.reason),
    safeStr(item.durationAllowed),
    safeStr(item.requesterWhatsapp),
    safeStr(item.status),
    safeStr(dept.status),
    safeStr(dept.decidedByName),
    safeStr(dept.decidedAt),
    safeStr(hr.status),
    safeStr(hr.decidedByName),
    safeStr(hr.decidedAt),
    safeStr(sec.status),
    safeStr(sec.decidedByName),
    safeStr(sec.decidedAt),
    safeStr(item.rejectedStage),
    safeStr(item.rejectedByName),
    safeStr(item.rejectNote),
    safeStr(item.createdByName),
    safeStr(item.createdAt),
    safeStr(item.updatedAt),
    JSON.stringify(item)
  ];
}

function mapHistoryRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.timestamp),
    safeStr(item.action),
    safeStr(item.summary),
    safeStr(item.actorName),
    safeStr(item.actorDepartment),
    safeStr(item.relatedId),
    JSON.stringify(item)
  ];
}

function mapMetaRow(meta) {
  return [
    safeStr(meta.id || 'hr-permit-meta'),
    safeStr(meta.updatedAt || new Date().toISOString()),
    safeNum(meta.totalPermits),
    safeNum(meta.pendingDeptCount),
    safeNum(meta.pendingHrCount),
    safeNum(meta.pendingSecurityCount),
    safeNum(meta.approvedCount),
    safeNum(meta.rejectedCount),
    safeNum(meta.totalHistory),
    JSON.stringify(meta)
  ];
}

function ensureAllSheets(ss) {
  Object.keys(SHEET_SCHEMAS).forEach(function (name) {
    ensureSheetWithHeader(ss, name, SHEET_SCHEMAS[name]);
  });
}

function ensureSheetWithHeader(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  const lastCol = Math.max(sheet.getLastColumn(), headers.length);
  const firstRow = sheet.getLastRow() >= 1 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  if (!headers.every(function (h, i) { return String(firstRow[i] || '') === h; })) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function replaceAllRows(ss, sheetName, items, mapperFn) {
  const headers = SHEET_SCHEMAS[sheetName];
  const sheet = ensureSheetWithHeader(ss, sheetName, headers);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).clearContent();
  }
  if (!items || !items.length) return 0;
  const rows = items.map(mapperFn);
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  return rows.length;
}

function upsertRowsById(ss, sheetName, items, mapperFn) {
  const headers = SHEET_SCHEMAS[sheetName];
  const sheet = ensureSheetWithHeader(ss, sheetName, headers);
  const idToRow = {};
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues().forEach(function (r, idx) {
      const id = String(r[0] || '').trim();
      if (id) idToRow[id] = idx + 2;
    });
  }
  items.forEach(function (item) {
    const row = mapperFn(item);
    const id = String(row[0] || '').trim();
    if (!id) return;
    if (idToRow[id]) sheet.getRange(idToRow[id], 1, 1, headers.length).setValues([row]);
    else {
      sheet.appendRow(row);
      idToRow[id] = sheet.getLastRow();
    }
  });
  return items.length;
}

function deleteRowById(ss, sheetName, id) {
  const target = String(id || '').trim();
  if (!target) return false;
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || '').trim() === target) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}

function readRowsAsObjects(ss, sheetName) {
  const headers = SHEET_SCHEMAS[sheetName];
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const rawIdx = headers.indexOf('_rawJson');
  const out = [];
  sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues().forEach(function (row) {
    if (rawIdx >= 0 && row[rawIdx]) {
      try {
        out.push(JSON.parse(String(row[rawIdx])));
        return;
      } catch (e) {}
    }
    const id = String(row[0] || '').trim();
    if (!id) return;
    const obj = {};
    headers.forEach(function (h, i) {
      if (h !== '_rawJson') obj[h] = row[i];
    });
    out.push(obj);
  });
  return out;
}

function safeStr(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function safeNum(val) {
  const n = Number(val);
  return isFinite(n) ? n : 0;
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
