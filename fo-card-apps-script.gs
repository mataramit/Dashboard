/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (FO - KEY CARD INVENTORY)
 * ==========================================================================
 * File ini digunakan untuk menyimpan database inventaris kartu kamar per shift
 * (menu FO -> Card) di Google Spreadsheet terpisah.
 *
 * Sheet yang dikelola otomatis:
 * - FO_Card_Logs      : Riwayat input inventaris kartu kamar setiap pergantian shift
 * - FO_Card_Daily_7D  : Rekap statistik harian 7 hari terakhir (termasuk kartu hilang)
 * - FO_Card_Meta      : Baseline total kartu kamar & metadata sinkronisasi
 *
 * Spreadsheet:
 * https://docs.google.com/spreadsheets/d/1DlBvJgYpUIiQcZP4wIT6Fk4HtyM4Bm_8ywbS5YkyV0w/edit?usp=sharing
 * Web App URL:
 * https://script.google.com/macros/s/AKfycbzNuiqag69U3kaK3X8oeFqa_JnOWDd1exyoO-2_AhVTnIi2h-zFwik3Rlo0TNtrelM/exec
 *
 * Cara Pasang:
 * 1. Buka Google Spreadsheet di atas.
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus seluruh kode bawaan di Code.gs lalu tempel seluruh isi file ini.
 * 4. Jika Anda mengisi Secret Key di menu FO -> Pengaturan (bagian FO Card),
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tidak memakai secret).
 * 5. Klik Deploy -> New deployment:
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) lalu tempel ke menu:
 *    FO -> Pengaturan -> 8B. Google Sheet FO Card.
 */

const FO_CARD_SPREADSHEET_ID = '1DlBvJgYpUIiQcZP4wIT6Fk4HtyM4Bm_8ywbS5YkyV0w'; // ID Spreadsheet FO Card Inventory
const SCRIPT_SECRET = ''; // Opsional: samakan dengan Secret Key di Dashboard

const SHEET_SCHEMAS = {
  FO_Card_Logs: [
    'id', 'dateWita', 'shift', 'guestCount', 'foDeskCount', 'fomSpareCount',
    'totalCounted', 'baselineTotal', 'lostCount', 'notes',
    'actorName', 'actorDepartment', 'submittedAt', '_rawJson'
  ],
  FO_Card_Daily_7D: [
    'dateWita', 'label', 'shiftsRecorded', 'guestCount', 'foDeskCount',
    'fomSpareCount', 'totalCounted', 'baselineTotal', 'lostCount', 'latestShift', '_rawJson'
  ],
  FO_Card_Meta: [
    'id', 'updatedAt', 'totalBaselineCards', 'totalLogs', 'latestLostCount', '_rawJson'
  ]
};

function getTargetSpreadsheet_() {
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {}
  if (FO_CARD_SPREADSHEET_ID) {
    return SpreadsheetApp.openById(FO_CARD_SPREADSHEET_ID);
  }
  throw new Error('Spreadsheet tidak ditemukan. Pasang script ini langsung dari Extensions -> Apps Script di Google Spreadsheet FO Key Card Inventory.');
}

function doGet() {
  try {
    const ss = getTargetSpreadsheet_();
    return jsonOut({
      ok: true,
      app: 'FO_CARD',
      spreadsheetName: ss.getName(),
      spreadsheetId: ss.getId(),
      message: 'Aston Inn Mataram FO Key Card Inventory Web App aktif.'
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);

    if (SCRIPT_SECRET && String(req.secret || '') !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script FO Card.' });
    }

    const ss = getTargetSpreadsheet_();
    ensureAllSheets(ss);

    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'FO_CARD',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const logsList = Array.isArray(payload.cardLogs) ? payload.cardLogs : [];
      const dailyList = Array.isArray(payload.dailyStats) ? payload.dailyStats : [];
      const logsCount = replaceAllRows(ss, 'FO_Card_Logs', logsList.slice(0, 2000), mapCardLogRow);
      const dailyCount = replaceAllRows(ss, 'FO_Card_Daily_7D', dailyList, mapDailyRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'FO_Card_Meta', [payload.meta], mapMetaRow)
        : 0;

      return jsonOut({
        ok: true,
        app: 'FO_CARD',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        syncedCounts: {
          FO_Card_Logs: logsCount,
          FO_Card_Daily_7D: dailyCount,
          FO_Card_Meta: metaCount
        }
      });
    }

    if (action === 'pull_all' || action === 'fetch_all') {
      const cardLogs = readRowsAsObjects(ss, 'FO_Card_Logs');
      const metaRows = readRowsAsObjects(ss, 'FO_Card_Meta');
      const meta = metaRows.length > 0 ? metaRows[0] : null;
      return jsonOut({
        ok: true,
        app: 'FO_CARD',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        payload: {
          cardLogs: cardLogs,
          meta: meta
        }
      });
    }

    if (action === 'delete_card_log') {
      const deleted = deleteRowById(ss, 'FO_Card_Logs', String(payload.id || ''));
      return jsonOut({
        ok: true,
        app: 'FO_CARD',
        spreadsheetName: ss.getName(),
        deleted: deleted
      });
    }

    return jsonOut({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    lock.releaseLock();
  }
}

function mapCardLogRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.dateWita),
    safeStr(item.shift),
    safeNum(item.guestCount),
    safeNum(item.foDeskCount),
    safeNum(item.fomSpareCount),
    safeNum(item.totalCounted),
    safeNum(item.baselineTotal),
    safeNum(item.lostCount),
    safeStr(item.notes),
    safeStr(item.actorName),
    safeStr(item.actorDepartment),
    safeStr(item.submittedAt),
    JSON.stringify(item)
  ];
}

function mapDailyRow(item) {
  return [
    safeStr(item.dateWita),
    safeStr(item.label),
    safeNum(item.shiftsRecorded),
    safeNum(item.guestCount),
    safeNum(item.foDeskCount),
    safeNum(item.fomSpareCount),
    safeNum(item.totalCounted),
    safeNum(item.baselineTotal),
    safeNum(item.lostCount),
    safeStr(item.latestShift),
    JSON.stringify(item)
  ];
}

function mapMetaRow(item) {
  return [
    safeStr(item.id || 'fo-card-meta'),
    safeStr(item.updatedAt || new Date().toISOString()),
    safeNum(item.totalBaselineCards),
    safeNum(item.totalLogs),
    safeNum(item.latestLostCount),
    JSON.stringify(item)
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
    if (idToRow[id]) {
      sheet.getRange(idToRow[id], 1, 1, headers.length).setValues([row]);
    } else {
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
