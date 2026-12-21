/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (HOUSEKEEPING / HK PA)
 * =======================================================================
 * Database Spreadsheet HK Public Area:
 * https://docs.google.com/spreadsheets/d/1zchx_B31spDAEyX3wMXRp9scvtmuqyX9jpvYWHhXgQ/edit
 * Web App Deployment URL aktif:
 * https://script.google.com/macros/s/AKfycbwTjF0cucMFU8-suyVUHsCxEXnyL3ieTZDgpAbfrhIuJ4bk1hJdaSnrvY6Wk7CYx0md/exec
 *
 * Cara Pasang & Deploy:
 * 1. Buka link Google Spreadsheet di atas.
 * 2. Klik menu: Extensions -> Apps Script.
 * 3. Hapus seluruh kode bawaan di Code.gs lalu tempel seluruh kode ini & Simpan (Ctrl+S).
 * 4. Jika Anda memakai Secret Key di menu HK -> Pengaturan -> Penyimpanan Google Spreadsheet,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (atau kosongkan '' jika tanpa secret).
 * 5. Klik Deploy -> New deployment -> pilih jenis "Web app":
 *    - Description: HK PA Database Sync
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Klik Deploy -> Authorize access -> pilih akun Google Anda -> klik Allow
 *    (mengizinkan akses Google Spreadsheet & Google Drive untuk penyimpanan foto bukti HK PA).
 * 7. Salin URL Web App (/exec) yang muncul, tempel di menu HK -> Pengaturan ->
 *    Penyimpanan Google Spreadsheet -> Simpan -> Tes Koneksi -> Aktifkan Auto-Sync.
 */

const HK_SPREADSHEET_ID = '1zchx_B31spDAEyX3wMXRp9scvtmuqyX9jpvYWHhXgQ';
const SCRIPT_SECRET = ''; // Opsional: samakan dengan Secret Key di Pengaturan HK
const HK_DRIVE_FOLDER_NAME = 'Aston Inn Mataram - HK PA Photos';

const SHEET_SCHEMAS = {
  HkPaSubmissions: [
    'id', 'reportDate', 'shift', 'shiftLabel', 'areaId', 'areaNo', 'areaTitle',
    'staffName', 'staffDepartment', 'submittedTimeWita', 'submittedAt',
    'yesCount', 'noCount', 'photoCount', 'answersSummary', 'drivePhotoUrls', '_rawJson'
  ],
  HkPaApprovals: [
    'id', 'reportDate', 'shift', 'status', 'submittedAreaCount', 'totalAreaCount',
    'approvedByName', 'approvedByDepartment', 'approvedTimeWita', 'approvedAt',
    'leaderNote', '_rawJson'
  ],
  HkPaAreas: [
    'id', 'no', 'title', 'questionCount', 'questionsSummary', 'updatedAt', '_rawJson'
  ],
  HkRoomSections: [
    'id', 'no', 'title', 'itemCount', 'itemsSummary', 'updatedAt', '_rawJson'
  ],
  HkRoomInspections: [
    'id', 'reportDate', 'submittedTimeWita', 'roomNumber', 'checkedByName',
    'checkedByDepartment', 'status', 'yesCount', 'noCount', 'photoCount',
    'approvedDate', 'approvedTimeWita', 'approvedByName', 'leaderNote',
    'issuesSummary', 'drivePhotoUrls', '_rawJson'
  ],
  HkHistory: [
    'id', 'timestamp', 'category', 'action', 'summary', 'reason',
    'actorName', 'actorDepartment', 'relatedId', '_rawJson'
  ],
  HkMeta: [
    'id', 'updatedAt', 'totalSubmissions', 'totalApprovals', 'totalAreas', '_rawJson'
  ]
};

function getTargetSpreadsheet_() {
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {}
  return SpreadsheetApp.openById(HK_SPREADSHEET_ID);
}

function doGet() {
  try {
    const ss = getTargetSpreadsheet_();
    return jsonOut({
      ok: true,
      app: 'HK',
      spreadsheetName: ss.getName(),
      spreadsheetId: ss.getId(),
      message: 'Aston Inn Mataram HK Public Area Spreadsheet Web App aktif.'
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
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script HK.' });
    }

    const ss = getTargetSpreadsheet_();
    ensureAllSheets(ss);

    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'HK',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'delete_submission') {
      const targetId = String(payload.id || '').trim();
      if (targetId) {
        deleteRowById(ss, 'HkPaSubmissions', targetId);
      }
      return jsonOut({
        ok: true,
        app: 'HK',
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'delete_room_inspection') {
      const targetId = String(payload.id || '').trim();
      if (targetId) {
        deleteRowById(ss, 'HkRoomInspections', targetId);
      }
      return jsonOut({
        ok: true,
        app: 'HK',
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'sync_all') {
      const photosById = (payload.photosById && typeof payload.photosById === 'object')
        ? payload.photosById
        : {};
      const uploadedDrivePhotos = {};
      const rawSubs = Array.isArray(payload.submissions) ? payload.submissions : [];
      const submissionsToWrite = [];

      for (let i = 0; i < rawSubs.length; i++) {
        const sub = rawSubs[i];
        if (!sub || !sub.id) continue;
        const copySub = Object.assign({}, sub);
        const rawAnswers = (sub.answers && typeof sub.answers === 'object') ? sub.answers : {};
        const nextAnswers = {};
        const qKeys = Object.keys(rawAnswers);
        for (let k = 0; k < qKeys.length; k++) {
          const qId = qKeys[k];
          const ans = rawAnswers[qId];
          if (!ans) continue;
          const copyAns = Object.assign({}, ans);
          if (!copyAns.driveFileId && copyAns.photoId && photosById[copyAns.photoId]) {
            try {
              const uploaded = saveHkPhotoToDrive_(
                copySub,
                copyAns,
                photosById[copyAns.photoId],
                'image/jpeg'
              );
              if (uploaded) {
                copyAns.driveFileId = uploaded.driveFileId;
                copyAns.driveUrl = uploaded.driveUrl;
                uploadedDrivePhotos[copyAns.photoId] = uploaded;
              }
            } catch (driveErr) {}
          }
          nextAnswers[qId] = copyAns;
        }
        copySub.answers = nextAnswers;
        submissionsToWrite.push(copySub);
      }

      const rawRoomInspections = Array.isArray(payload.roomInspections)
        ? payload.roomInspections
        : [];
      const roomInspectionsToWrite = [];
      for (let i = 0; i < rawRoomInspections.length; i++) {
        const ri = rawRoomInspections[i];
        if (!ri || !ri.id) continue;
        const copyRi = Object.assign({}, ri);
        if (!copyRi.driveFileId && copyRi.photoId && photosById[copyRi.photoId]) {
          try {
            const uploaded = saveHkPhotoToDrive_(
              {
                reportDate: copyRi.reportDate,
                shift: 'room-' + (copyRi.roomNumber || 'rm'),
                areaTitleSnapshot: 'Room-' + (copyRi.roomNumber || 'rm'),
                areaId: copyRi.id
              },
              { photoId: copyRi.photoId },
              photosById[copyRi.photoId],
              'image/jpeg',
              'HKRI'
            );
            if (uploaded) {
              copyRi.driveFileId = uploaded.driveFileId;
              copyRi.driveUrl = uploaded.driveUrl;
              uploadedDrivePhotos[copyRi.photoId] = uploaded;
            }
          } catch (driveErr) {}
        }
        roomInspectionsToWrite.push(copyRi);
      }

      const areaList = Array.isArray(payload.areas) ? payload.areas : [];
      const approvalList = Array.isArray(payload.approvals) ? payload.approvals : [];
      const roomSectionList = Array.isArray(payload.roomSections) ? payload.roomSections : [];
      const historyList = Array.isArray(payload.history) ? payload.history : [];

      const areaCount = replaceAllRows(ss, 'HkPaAreas', areaList, mapAreaRow);
      const subCount = upsertRowsById(ss, 'HkPaSubmissions', submissionsToWrite, mapSubmissionRow);
      const appCount = upsertRowsById(ss, 'HkPaApprovals', approvalList, mapApprovalRow);
      const roomSectionCount = roomSectionList.length > 0
        ? replaceAllRows(ss, 'HkRoomSections', roomSectionList, mapRoomSectionRow)
        : 0;
      const roomInspCount = upsertRowsById(ss, 'HkRoomInspections', roomInspectionsToWrite, mapRoomInspectionRow);
      const histCount = upsertRowsById(ss, 'HkHistory', historyList, mapHistoryRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'HkMeta', [payload.meta], mapMetaRow)
        : 0;

      return jsonOut({
        ok: true,
        app: 'HK',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          HkPaAreas: areaCount,
          HkPaSubmissions: subCount,
          HkPaApprovals: appCount,
          HkRoomSections: roomSectionCount,
          HkRoomInspections: roomInspCount,
          HkHistory: histCount,
          HkMeta: metaCount
        },
        payload: {
          uploadedDrivePhotos: uploadedDrivePhotos
        }
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      const metaRows = readRawJsonRows(ss, 'HkMeta');
      const meta = metaRows.length > 0 ? metaRows[0] : {};
      const areaRows = readRawJsonRows(ss, 'HkPaAreas');
      const areas = areaRows.length > 0
        ? areaRows
        : (Array.isArray(meta.areas) ? meta.areas : []);
      const roomSectionRows = readRawJsonRows(ss, 'HkRoomSections');
      const roomSections = roomSectionRows.length > 0
        ? roomSectionRows
        : (Array.isArray(meta.roomSections) ? meta.roomSections : []);

      return jsonOut({
        ok: true,
        app: 'HK',
        spreadsheetName: ss.getName(),
        payload: {
          areas: areas,
          submissions: readRawJsonRows(ss, 'HkPaSubmissions'),
          approvals: readRawJsonRows(ss, 'HkPaApprovals'),
          roomSections: roomSections,
          roomInspections: readRawJsonRows(ss, 'HkRoomInspections'),
          history: readRawJsonRows(ss, 'HkHistory')
        }
      });
    }

    return jsonOut({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeCell_(val) {
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = val == null ? '' : String(val);
  return s.length > 48000 ? s.slice(0, 48000) : s;
}

function safeRow_(row) {
  const out = [];
  for (let i = 0; i < row.length; i++) {
    out.push(safeCell_(row[i]));
  }
  return out;
}

function ensureAllSheets(ss) {
  const names = Object.keys(SHEET_SCHEMAS);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const headers = SHEET_SCHEMAS[name];
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      const headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange.setBackground('#0B1B36');
      headerRange.setFontColor('#E7C675');
      headerRange.setFontWeight('bold');
      sheet.setFrozenRows(1);
    } else if (sheet.getLastRow() === 0) {
      const headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setValues([headers]);
      headerRange.setBackground('#0B1B36');
      headerRange.setFontColor('#E7C675');
      headerRange.setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }
}

function upsertRowsById(ss, sheetName, items, mapper) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const sheet = ss.getSheetByName(sheetName);
  const cols = SHEET_SCHEMAS[sheetName].length;
  const lastRow = sheet.getLastRow();
  const rowIndexById = {};
  let existingValues = [];

  if (lastRow > 1) {
    existingValues = sheet.getRange(2, 1, lastRow - 1, cols).getValues();
    for (let i = 0; i < existingValues.length; i++) {
      const id = String(existingValues[i][0] || '').trim();
      if (id) rowIndexById[id] = i;
    }
  }

  let updatedExisting = false;
  const toAppend = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const row = safeRow_(mapper(item));
    const id = String(row[0] || '').trim();
    if (!id) continue;
    if (Object.prototype.hasOwnProperty.call(rowIndexById, id)) {
      existingValues[rowIndexById[id]] = row;
      updatedExisting = true;
    } else {
      toAppend.push(row);
    }
  }

  if (updatedExisting && existingValues.length > 0) {
    sheet.getRange(2, 1, existingValues.length, cols).setValues(existingValues);
  }

  if (toAppend.length > 0) {
    const start = sheet.getLastRow() + 1;
    sheet.getRange(start, 1, toAppend.length, cols).setValues(toAppend);
  }
  return items.length;
}

function replaceAllRows(ss, sheetName, items, mapper) {
  const sheet = ss.getSheetByName(sheetName);
  const cols = SHEET_SCHEMAS[sheetName].length;
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (!Array.isArray(items) || items.length === 0) return 0;
  const rows = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i]) rows.push(safeRow_(mapper(items[i])));
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, cols).setValues(rows);
  }
  return rows.length;
}

function readRawJsonRows(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const cols = SHEET_SCHEMAS[sheetName].length;
  const values = sheet.getRange(2, cols, sheet.getLastRow() - 1, 1).getValues();
  const out = [];
  for (let i = 0; i < values.length; i++) {
    const raw = values[i][0];
    if (!raw) continue;
    try {
      out.push(JSON.parse(String(raw)));
    } catch (e) {}
  }
  return out;
}

function deleteRowById(ss, sheetName, id) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    if (String(values[i][0] || '').trim() === id) {
      sheet.deleteRow(i + 2);
      return true;
    }
  }
  return false;
}

function getShiftLabel_(shift) {
  if (shift === 'pagi') return 'Shift Pagi';
  if (shift === 'sore') return 'Shift Sore';
  if (shift === 'malam') return 'Shift Malam';
  return String(shift || '');
}

function mapSubmissionRow(item) {
  const answers = (item.answers && typeof item.answers === 'object') ? item.answers : {};
  const keys = Object.keys(answers);
  let yesCount = 0;
  let noCount = 0;
  let photoCount = 0;
  const summaryParts = [];
  const driveUrls = [];

  for (let i = 0; i < keys.length; i++) {
    const ans = answers[keys[i]];
    if (!ans) continue;
    if (ans.yesNo === 'yes') yesCount += 1;
    if (ans.yesNo === 'no') noCount += 1;
    if (ans.photoId) photoCount += 1;
    const label = ans.questionLabelSnapshot || keys[i];
    const isText = ans.questionTypeSnapshot === 'text' || (ans.textValue != null && ans.textValue !== '' && !ans.yesNo);
    const valStr = isText ? String(ans.textValue || '') : String(ans.yesNo || '').toUpperCase();
    summaryParts.push(
      label + '=' + valStr + (ans.remark ? ' (' + ans.remark + ')' : '')
    );
    if (ans.driveUrl) {
      driveUrls.push(ans.driveUrl);
    }
  }

  return [
    item.id || '',
    item.reportDate || '',
    item.shift || '',
    getShiftLabel_(item.shift),
    item.areaId || '',
    Number(item.areaNoSnapshot || 0),
    item.areaTitleSnapshot || '',
    item.staffName || '',
    item.staffDepartment || '',
    item.submittedTimeWita || '',
    item.submittedAt || '',
    yesCount,
    noCount,
    photoCount,
    summaryParts.join(' | ').slice(0, 1200),
    driveUrls.join(' | ').slice(0, 1200),
    JSON.stringify(item)
  ];
}

function mapApprovalRow(item) {
  return [
    item.id || '',
    item.reportDate || '',
    item.shift || '',
    item.status || 'approved',
    Number(item.submittedAreaCount || 0),
    Number(item.totalAreaCount || 0),
    item.approvedByName || '',
    item.approvedByDepartment || '',
    item.approvedTimeWita || '',
    item.approvedAt || '',
    item.leaderNote || '',
    JSON.stringify(item)
  ];
}

function mapAreaRow(item) {
  const qs = Array.isArray(item.questions) ? item.questions : [];
  const qLabels = [];
  for (let i = 0; i < qs.length; i++) {
    if (qs[i] && qs[i].label) qLabels.push((i + 1) + '. ' + qs[i].label);
  }
  return [
    item.id || '',
    Number(item.no || 0),
    item.title || '',
    qs.length,
    qLabels.join(' | ').slice(0, 1200),
    new Date().toISOString(),
    JSON.stringify(item)
  ];
}

function mapRoomSectionRow(item) {
  const qs = Array.isArray(item.questions) ? item.questions : [];
  const qLabels = [];
  for (let i = 0; i < qs.length; i++) {
    if (qs[i] && qs[i].label) qLabels.push((i + 1) + '. ' + qs[i].label);
  }
  return [
    item.id || '',
    Number(item.no || 0),
    item.title || '',
    qs.length,
    qLabels.join(' | ').slice(0, 1200),
    new Date().toISOString(),
    JSON.stringify(item)
  ];
}

function mapRoomInspectionRow(item) {
  const items = Array.isArray(item.orderedItems)
    ? item.orderedItems
    : (item.answers && typeof item.answers === 'object' ? Object.keys(item.answers).map(function (k) { return item.answers[k]; }) : []);
  let yesCount = Number(item.yesCount || 0);
  let noCount = Number(item.noCount || 0);
  const issues = [];
  if (yesCount === 0 && noCount === 0 && items.length > 0) {
    for (let i = 0; i < items.length; i++) {
      if (items[i] && items[i].status === 'yes') yesCount += 1;
      if (items[i] && items[i].status === 'no') noCount += 1;
    }
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it && it.status === 'no') {
      issues.push((it.questionLabelSnapshot || it.questionId) + (it.remark ? ' (' + it.remark + ')' : ''));
    }
  }
  return [
    item.id || '',
    item.reportDate || '',
    item.submittedTimeWita || '',
    item.roomNumber || '',
    item.checkedByName || '',
    item.checkedByDepartment || '',
    item.status || 'pending_approval',
    yesCount,
    noCount,
    item.photoId ? 1 : 0,
    item.approvedDate || '',
    item.approvedTimeWita || '',
    item.approvedByName || '',
    item.leaderNote || '',
    issues.join(' | ').slice(0, 1200),
    item.driveUrl || '',
    JSON.stringify(item)
  ];
}

function mapHistoryRow(item) {
  return [
    item.id || '',
    item.timestamp || '',
    item.category || '',
    item.action || '',
    item.summary || '',
    item.reason || '',
    item.actorName || '',
    item.actorDepartment || '',
    item.relatedId || '',
    JSON.stringify(item)
  ];
}

function mapMetaRow(meta) {
  let rawMeta = JSON.stringify(meta);
  if (rawMeta.length > 48000) {
    const compact = Object.assign({}, meta);
    delete compact.areas;
    delete compact.roomSections;
    rawMeta = JSON.stringify(compact);
  }
  return [
    meta.id || 'hk-meta-active',
    meta.updatedAt || new Date().toISOString(),
    Number(meta.totalSubmissions || 0),
    Number(meta.totalApprovals || 0),
    Number(meta.totalAreas || 0),
    rawMeta
  ];
}

function ensureHkPhotosFolder_(reportDate) {
  const rootIter = DriveApp.getFoldersByName(HK_DRIVE_FOLDER_NAME);
  const rootFolder = rootIter.hasNext()
    ? rootIter.next()
    : DriveApp.createFolder(HK_DRIVE_FOLDER_NAME);
  const dateLabel = String(reportDate || '').trim();
  if (!dateLabel) return rootFolder;
  const subIter = rootFolder.getFoldersByName(dateLabel);
  if (subIter.hasNext()) return subIter.next();
  return rootFolder.createFolder(dateLabel);
}

function sanitizeFilenamePart_(str, fallback) {
  const clean = String(str || '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return clean ? clean.slice(0, 32) : fallback;
}

function saveHkPhotoToDrive_(sub, ans, photoBase64, photoMimeType, prefix) {
  if (!photoBase64) return null;
  const folder = ensureHkPhotosFolder_(sub.reportDate);
  const cleanBase64 = String(photoBase64).replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const bytes = Utilities.base64Decode(cleanBase64);
  const mime = photoMimeType || 'image/jpeg';
  const filePrefix = prefix || 'HKPA';
  const fileName =
    filePrefix + '_' +
    sanitizeFilenamePart_(sub.reportDate, 'date') + '_' +
    sanitizeFilenamePart_(sub.shift, 'shift') + '_' +
    sanitizeFilenamePart_(sub.areaTitleSnapshot || sub.areaId, 'area') + '_' +
    sanitizeFilenamePart_(ans.photoId, 'img') + '.jpg';
  const blob = Utilities.newBlob(bytes, mime, fileName);
  const file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}
  return {
    driveFileId: file.getId(),
    driveUrl: file.getUrl()
  };
}
