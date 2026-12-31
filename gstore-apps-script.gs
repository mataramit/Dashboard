/**
 * ============================================================================
 * ASTON INN MATARAM — GOOGLE APPS SCRIPT PENYIMPANAN KHUSUS FINANCE · GSTORE
 * ============================================================================
 * Spreadsheet khusus Finance · GStore (General Store):
 * https://docs.google.com/spreadsheets/d/12rj1X6b3jrE5xfhZ5KmuZ4yzSqpr48bC5FKDFp8bBNM/edit?usp=sharing
 * Web App Deployment Aktif (/exec):
 * https://script.google.com/macros/s/AKfycbyRq0C1rOQxgA261IQM_aQp0fL2k6cQpPfwuoygOG--Xhbiaf99ECOjrQAlhFRxems__w/exec
 *
 * Cara Pasang (1 Google Spreadsheet khusus Finance · GStore):
 * 1. Buka Google Spreadsheet GStore di atas.
 * 2. Klik menu Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan di Code.gs, lalu tempel seluruh script ini dan simpan.
 * 4. Jika Anda memakai Secret Key di menu IT -> Database -> Finance · GStore,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tanpa secret).
 * 5. Klik Deploy -> New deployment -> Type: Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) lalu tempel ke menu IT -> Database -> Finance · GStore.
 */

const SCRIPT_SECRET = '';

const SHEET_SCHEMAS = {
  GStoreItems: [
    'id', 'name', 'qty', 'lastInDate', 'lastOutDate',
    'updatedByName', 'updatedByDepartment', 'updatedByKey',
    'updatedAtWita', 'updatedAt', 'createdAt', '_rawJson'
  ],
  GStoreLogs: [
    'id', 'action', 'source', 'transactionDate', 'itemId', 'itemName',
    'delta', 'qtyAfter',
    'actorName', 'actorDepartment', 'actorKey',
    'timeWita', 'timestamp', 'isAfterHours', 'note', '_rawJson'
  ],
  GStoreMeta: [
    'id', 'updatedAt', 'totalItems', 'totalQty',
    'todayInQty', 'todayOutQty', 'afterHoursOutCount',
    'totalLogs', '_rawJson'
  ]
};

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonOut({
      ok: true,
      app: 'FINANCE_GSTORE',
      spreadsheetName: ss.getName(),
      message: 'Aston Inn Mataram Finance · GStore Spreadsheet Web App aktif.'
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
      return jsonOut({ ok: false, error: 'Secret key Spreadsheet GStore tidak cocok.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureAllSheets(ss);

    const action = String(req.action || 'ping').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'FINANCE_GSTORE',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const items = Array.isArray(payload.items) ? payload.items : [];
      const logs = Array.isArray(payload.logs) ? payload.logs : [];
      const itemCount = replaceAllRows(ss, 'GStoreItems', items, mapItemRow);
      const logCount = replaceAllRows(ss, 'GStoreLogs', logs, mapLogRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'GStoreMeta', [payload.meta], mapMetaRow)
        : 0;
      return jsonOut({
        ok: true,
        app: 'FINANCE_GSTORE',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          GStoreItems: itemCount,
          GStoreLogs: logCount,
          GStoreMeta: metaCount
        }
      });
    }

    if (action === 'delete_item') {
      const targetId = String(payload.id || '').trim();
      const deleted = targetId ? deleteRowById(ss, 'GStoreItems', targetId) : false;
      return jsonOut({
        ok: true,
        app: 'FINANCE_GSTORE',
        spreadsheetName: ss.getName(),
        deleted: deleted
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      const metaList = readRowsAsObjects(ss, 'GStoreMeta');
      return jsonOut({
        ok: true,
        app: 'FINANCE_GSTORE',
        spreadsheetName: ss.getName(),
        payload: {
          items: readRowsAsObjects(ss, 'GStoreItems'),
          logs: readRowsAsObjects(ss, 'GStoreLogs'),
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

function mapItemRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.name),
    safeNum(item.qty),
    safeStr(item.lastInDate),
    safeStr(item.lastOutDate),
    safeStr(item.updatedByName),
    safeStr(item.updatedByDepartment),
    safeStr(item.updatedByKey),
    safeStr(item.updatedAtWita),
    safeStr(item.updatedAt),
    safeStr(item.createdAt),
    JSON.stringify(item)
  ];
}

function mapLogRow(log) {
  return [
    safeStr(log.id),
    safeStr(log.action),
    safeStr(log.source),
    safeStr(log.transactionDate),
    safeStr(log.itemId),
    safeStr(log.itemName),
    safeNum(log.delta),
    safeNum(log.qtyAfter),
    safeStr(log.actorName),
    safeStr(log.actorDepartment),
    safeStr(log.actorKey),
    safeStr(log.timeWita),
    safeStr(log.timestamp),
    log.isAfterHours ? 'YA' : 'TIDAK',
    safeStr(log.note),
    JSON.stringify(log)
  ];
}

function mapMetaRow(meta) {
  return [
    safeStr(meta.id || 'gstore-meta'),
    safeStr(meta.updatedAt || new Date().toISOString()),
    safeNum(meta.totalItems),
    safeNum(meta.totalQty),
    safeNum(meta.todayInQty),
    safeNum(meta.todayOutQty),
    safeNum(meta.afterHoursOutCount),
    safeNum(meta.totalLogs),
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
