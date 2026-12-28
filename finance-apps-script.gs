/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (FINANCE - FB STORE)
 * =====================================================================
 * File ini digunakan untuk menyimpan database Finance -> FB Store
 * (Artikel F&B, Barang Masuk, Barang Keluar, dan Audit Adjustment Stok)
 * di Google Spreadsheet terpisah.
 *
 * Cara Pasang:
 * 1. Buat Google Spreadsheet baru di Google Drive (mis. "Database Finance FB Store").
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus seluruh kode bawaan di Code.gs lalu tempel seluruh isi file ini.
 * 4. Jika nanti Anda mengisi Secret Key di menu Finance -> FB Store -> Pengaturan,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tidak memakai secret).
 * 5. Klik Deploy -> New deployment:
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) lalu tempel ke menu:
 *    Finance -> FB Store -> Pengaturan -> Penyimpanan Google Spreadsheet.
 */

const FINANCE_SPREADSHEET_ID = '1MwNFzoq1eG1eyamZpY5NM5oeEoj1ggv90CiGEVQ522w'; // Database FB
const SCRIPT_SECRET = ''; // Opsional: samakan dengan Secret Key di Dashboard

const SHEET_SCHEMAS = {
  FbArticles: [
    'id', 'sku', 'name', 'category', 'unit',
    'currentStock', 'minStock', 'unitCost', 'active',
    'createdAt', 'updatedAt', 'updatedBy', '_rawJson'
  ],
  FbMovements: [
    'id', 'movementDate', 'movementTimeWita', 'type',
    'articleId', 'skuSnapshot', 'nameSnapshot', 'unitSnapshot',
    'qty', 'beforeStock', 'afterStock',
    'referenceNo', 'department', 'note',
    'actorName', 'actorDepartment', 'createdAt', '_rawJson'
  ],
  FbMeta: [
    'id', 'updatedAt', 'totalArticles', 'totalMovements',
    'totalInCount', 'totalOutCount', 'totalAdjustments', '_rawJson'
  ]
};

function getTargetSpreadsheet_() {
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {}
  if (FINANCE_SPREADSHEET_ID) {
    return SpreadsheetApp.openById(FINANCE_SPREADSHEET_ID);
  }
  throw new Error('Spreadsheet tidak ditemukan. Pasang script ini langsung dari Extensions -> Apps Script di file Google Spreadsheet Finance FB Store.');
}

function doGet() {
  try {
    const ss = getTargetSpreadsheet_();
    return jsonOut({
      ok: true,
      app: 'FINANCE_FB',
      spreadsheetName: ss.getName(),
      spreadsheetId: ss.getId(),
      message: 'Aston Inn Mataram Finance FB Store Spreadsheet Web App aktif.'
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
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script Finance FB Store.' });
    }

    const ss = getTargetSpreadsheet_();
    ensureAllSheets(ss);

    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'FINANCE_FB',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const articlesList = Array.isArray(payload.articles) ? payload.articles : [];
      const movementsList = Array.isArray(payload.movements) ? payload.movements : [];

      const articlesCount = replaceAllRows(ss, 'FbArticles', articlesList, mapArticleRow);
      const movementsCount = replaceAllRows(ss, 'FbMovements', movementsList.slice(0, 2000), mapMovementRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'FbMeta', [payload.meta], mapMetaRow)
        : 0;

      return jsonOut({
        ok: true,
        app: 'FINANCE_FB',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        counts: {
          articles: articlesCount,
          movements: movementsCount,
          meta: metaCount
        }
      });
    }

    if (action === 'pull_all') {
      const articles = readRowsAsObjects(ss, 'FbArticles');
      const movements = readRowsAsObjects(ss, 'FbMovements');
      return jsonOut({
        ok: true,
        app: 'FINANCE_FB',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId(),
        data: {
          articles: articles,
          movements: movements
        }
      });
    }

    if (action === 'delete_article') {
      const deleted = deleteRowById(ss, 'FbArticles', String(payload.id || ''));
      return jsonOut({ ok: true, deleted: deleted });
    }

    if (action === 'delete_movement') {
      const deleted = deleteRowById(ss, 'FbMovements', String(payload.id || ''));
      return jsonOut({ ok: true, deleted: deleted });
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

function mapArticleRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.sku),
    safeStr(item.name),
    safeStr(item.category),
    safeStr(item.unit),
    safeNum(item.currentStock),
    safeNum(item.minStock),
    safeNum(item.unitCost),
    item.active === false ? 'FALSE' : 'TRUE',
    safeStr(item.createdAt),
    safeStr(item.updatedAt),
    safeStr(item.updatedBy),
    JSON.stringify(item)
  ];
}

function mapMovementRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.movementDate),
    safeStr(item.movementTimeWita),
    safeStr(item.type),
    safeStr(item.articleId),
    safeStr(item.skuSnapshot),
    safeStr(item.nameSnapshot),
    safeStr(item.unitSnapshot),
    safeNum(item.qty),
    safeNum(item.beforeStock),
    safeNum(item.afterStock),
    safeStr(item.referenceNo),
    safeStr(item.department),
    safeStr(item.note),
    safeStr(item.actorName),
    safeStr(item.actorDepartment),
    safeStr(item.createdAt),
    JSON.stringify(item)
  ];
}

function mapMetaRow(item) {
  return [
    safeStr(item.id || 'finance-fb-meta'),
    safeStr(item.updatedAt),
    safeNum(item.totalArticles),
    safeNum(item.totalMovements),
    safeNum(item.totalInCount),
    safeNum(item.totalOutCount),
    safeNum(item.totalAdjustments),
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
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  const lastCol = Math.max(sheet.getLastColumn(), headers.length);
  const firstRow = sheet.getLastRow() >= 1
    ? sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    : [];
  const headerMatches = headers.every(function (h, idx) {
    return String(firstRow[idx] || '') === h;
  });
  if (!headerMatches) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function replaceAllRows(ss, sheetName, items, mapperFn) {
  const headers = SHEET_SCHEMAS[sheetName];
  const sheet = ensureSheetWithHeader(ss, sheetName, headers);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (!items || !items.length) return 0;
  const rows = items.map(mapperFn);
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  return rows.length;
}

function upsertRowsById(ss, sheetName, items, mapperFn) {
  const headers = SHEET_SCHEMAS[sheetName];
  const sheet = ensureSheetWithHeader(ss, sheetName, headers);
  const lastRow = sheet.getLastRow();
  const idToRow = {};
  if (lastRow > 1) {
    const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    ids.forEach(function (r, idx) {
      const id = String(r[0] || '').trim();
      if (id) idToRow[id] = idx + 2;
    });
  }
  items.forEach(function (item) {
    const row = mapperFn(item);
    const id = String(row[0] || '').trim();
    if (!id) return;
    const existingRow = idToRow[id];
    if (existingRow) {
      sheet.getRange(existingRow, 1, 1, headers.length).setValues([row]);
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
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
  const out = [];
  values.forEach(function (row) {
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
  // Cegah formula injection di Google Sheets
  if (/^[=+\-@\t\r]/.test(s)) return "'" + s;
  return s;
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
