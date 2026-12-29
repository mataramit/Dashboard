/**
 * ============================================================================
 * ASTON INN MATARAM — GOOGLE APPS SCRIPT PENYIMPANAN KHUSUS SALES CALL
 * ============================================================================
 * Spreadsheet khusus Sales Call:
 * https://docs.google.com/spreadsheets/d/1bWL0NUVxcukIY8DL9FdD0gK4fA6B-yisvA8lOb_KwdU/edit?usp=sharing
 * Web App Deployment URL aktif:
 * https://script.google.com/macros/s/AKfycbxApL3evlkE9d6INfYfCIw-pV1IuKUoWM4nfKux-3F2dl4Nhdw0edHroKFTPabwsjPIhw/exec
 *
 * Cara Pasang (1 Google Spreadsheet khusus Sales Call):
 * 1. Buat Google Spreadsheet baru (mis. "DB Aston Sales Call").
 * 2. Klik menu Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan di Code.gs, lalu tempel seluruh script ini dan simpan.
 * 4. Jika Anda memakai Secret Key di menu IT -> Database -> Sales Call,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tanpa secret).
 * 5. Klik Deploy -> New deployment -> Type: Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 *    Saat diminta izin Google Drive, klik Allow agar foto Sales Call otomatis
 *    tersimpan ke folder "Aston Inn Mataram - Sales Call Photos".
 * 6. Salin URL Web App (/exec) lalu tempel ke menu IT -> Database -> Sales Call.
 */

const SCRIPT_SECRET = '';
const SALES_DRIVE_FOLDER_NAME = 'Aston Inn Mataram - Sales Call Photos';

const SHEET_SCHEMAS = {
  SalesCalls: [
    'id', 'capturedTimeWita', 'salesName', 'salesDepartment', 'clientLocation',
    'contactPerson', 'latitude', 'longitude', 'gpsAccuracyMeters', 'gpsAddress',
    'notes', 'driveFileId', 'driveUrl', 'photoId', 'createdAt', '_rawJson'
  ],
  SalesMeta: [
    'id', 'updatedAt', 'totalCalls', 'totalWithPhotoDrive', '_rawJson'
  ]
};

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonOut({
      ok: true,
      app: 'SALES',
      spreadsheetName: ss.getName(),
      message: 'Aston Inn Mataram Sales Call Spreadsheet Web App aktif.'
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
      return jsonOut({ ok: false, error: 'Secret key Spreadsheet Sales tidak cocok.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureAllSheets(ss);

    const action = String(req.action || 'ping').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'SALES',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_sales_call') {
      const callObj = (payload.call && typeof payload.call === 'object')
        ? Object.assign({}, payload.call)
        : null;
      if (!callObj || !callObj.id) {
        return jsonOut({ ok: false, error: 'Data Sales Call tidak valid.' });
      }
      if (!callObj.driveFileId && payload.photoBase64) {
        const uploaded = saveSalesPhotoToDrive(
          callObj,
          payload.photoBase64,
          payload.photoMimeType
        );
        if (uploaded) {
          callObj.driveFileId = uploaded.driveFileId;
          callObj.driveUrl = uploaded.driveUrl;
        }
      }
      upsertRowsById(ss, 'SalesCalls', [callObj], mapSalesCallRow);
      return jsonOut({
        ok: true,
        app: 'SALES',
        spreadsheetName: ss.getName(),
        driveFileId: callObj.driveFileId || '',
        driveUrl: callObj.driveUrl || ''
      });
    }

    if (action === 'delete_sales_call') {
      const targetId = String(payload.id || '').trim();
      if (targetId) {
        deleteRowById(ss, 'SalesCalls', targetId);
      }
      if (payload.driveFileId) {
        try {
          DriveApp.getFileById(String(payload.driveFileId)).setTrashed(true);
        } catch (driveErr) {}
      }
      return jsonOut({
        ok: true,
        app: 'SALES',
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'sync_all') {
      const salesListRaw = Array.isArray(payload.salesCalls) ? payload.salesCalls : [];
      const salesPhotosById = (payload.salesPhotosById && typeof payload.salesPhotosById === 'object')
        ? payload.salesPhotosById
        : {};
      const uploadedDrivePhotos = {};
      const salesList = [];
      for (let i = 0; i < salesListRaw.length; i++) {
        const sc = salesListRaw[i];
        if (!sc) continue;
        const copy = Object.assign({}, sc);
        if (!copy.driveFileId && salesPhotosById[copy.id]) {
          try {
            const uploaded = saveSalesPhotoToDrive(copy, salesPhotosById[copy.id], 'image/jpeg');
            if (uploaded) {
              copy.driveFileId = uploaded.driveFileId;
              copy.driveUrl = uploaded.driveUrl;
              uploadedDrivePhotos[copy.id] = uploaded;
            }
          } catch (driveErr) {}
        }
        salesList.push(copy);
      }

      const salesCount = replaceAllRows(ss, 'SalesCalls', salesList, mapSalesCallRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'SalesMeta', [payload.meta], mapMetaRow)
        : 0;

      return jsonOut({
        ok: true,
        app: 'SALES',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          SalesCalls: salesCount,
          SalesMeta: metaCount
        },
        payload: {
          uploadedDrivePhotos: uploadedDrivePhotos
        }
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      const metaList = readRowsAsObjects(ss, 'SalesMeta');
      return jsonOut({
        ok: true,
        app: 'SALES',
        spreadsheetName: ss.getName(),
        payload: {
          salesCalls: readRowsAsObjects(ss, 'SalesCalls'),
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

function mapSalesCallRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.capturedTimeWita),
    safeStr(item.salesName),
    safeStr(item.salesDepartment),
    safeStr(item.clientLocation),
    safeStr(item.contactPerson),
    item.latitude !== null && item.latitude !== undefined ? item.latitude : '',
    item.longitude !== null && item.longitude !== undefined ? item.longitude : '',
    item.gpsAccuracyMeters !== null && item.gpsAccuracyMeters !== undefined ? item.gpsAccuracyMeters : '',
    safeStr(item.gpsAddress),
    safeStr(item.notes),
    safeStr(item.driveFileId),
    safeStr(item.driveUrl),
    safeStr(item.photoId),
    safeStr(item.createdAt),
    JSON.stringify(item)
  ];
}

function mapMetaRow(meta) {
  return [
    safeStr(meta.id || 'sales-meta'),
    safeStr(meta.updatedAt || new Date().toISOString()),
    safeNum(meta.totalCalls),
    safeNum(meta.totalWithPhotoDrive),
    JSON.stringify(meta)
  ];
}

function ensureSalesPhotosFolder() {
  const iter = DriveApp.getFoldersByName(SALES_DRIVE_FOLDER_NAME);
  if (iter.hasNext()) {
    return iter.next();
  }
  return DriveApp.createFolder(SALES_DRIVE_FOLDER_NAME);
}

function sanitizeFilenamePart(str, fallback) {
  const clean = String(str || '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return clean ? clean.slice(0, 32) : fallback;
}

function saveSalesPhotoToDrive(call, photoBase64, photoMimeType) {
  if (!photoBase64) return null;
  const folder = ensureSalesPhotosFolder();
  const cleanBase64 = String(photoBase64).replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const bytes = Utilities.base64Decode(cleanBase64);
  const mime = photoMimeType || 'image/jpeg';
  const stamp = String(call.capturedAt || call.createdAt || new Date().toISOString()).slice(0, 16).replace(/[:T]/g, '-');
  const fileName = 'SalesCall_' + stamp + '_' + sanitizeFilenamePart(call.salesName, 'Sales') + '_' + sanitizeFilenamePart(call.clientLocation, 'Lokasi') + '_' + sanitizeFilenamePart(call.id, 'sc') + '.jpg';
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
