/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (DASHBOARD & USERS)
 * =====================================================================
 * Pasang script ini di Google Spreadsheet khusus Dashboard:
 * https://docs.google.com/spreadsheets/d/1bKPdzXC_-SwzXdgQ401hHCKgcQO5R-1NnG0a0COf490/edit
 * Web App Deployment URL aktif:
 * https://script.google.com/macros/s/AKfycbw6DrITPYbQW3rGknzUlhC1h7yAkfyydah3TFoI5aH9GO6bjQ6CC-zt4ps8ix0NwCPvrA/exec
 *
 * Cara Pasang:
 * 1. Buka Google Spreadsheet Dashboard Anda.
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus seluruh kode bawaan di Code.gs lalu tempel kode ini.
 * 4. Jika Anda mengisi Secret Key di menu Pengguna -> Spreadsheet Dashboard,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tidak memakai secret).
 * 5. Klik Deploy -> New deployment (atau Manage deployments -> Edit -> New version):
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) dan tempel ke Pengaturan Spreadsheet di menu Pengguna.
 */

const SCRIPT_SECRET = ''; // Opsional: samakan dengan Secret Key di Dashboard

const SHEET_SCHEMAS = {
  Users: [
    'id', 'authType', 'username', 'email', 'contactEmail', 'displayName',
    'department', 'whatsappNumber', 'isDepartmentAdmin', 'isActive', 'isOwner',
    'permissions', 'lastLoginAt', 'updatedAt', '_rawJson'
  ],
  AccessRequests: [
    'id', 'status', 'authType', 'username', 'email', 'contactEmail',
    'displayName', 'department', 'whatsappNumber', 'createdAt',
    'reviewedAt', 'reviewedBy', 'rejectReason', '_rawJson'
  ],
  SignageScreens: [
    'id', 'slug', 'propertyName', 'location', 'screenName',
    'orientation', 'fitMode', 'isEnabled', 'updatedAt', '_rawJson'
  ],
  SignageEvents: [
    'id', 'title', 'screenIds', 'durationSeconds', 'transitionType',
    'startDate', 'endDate', 'isActive', 'mediaCount', 'updatedAt', '_rawJson'
  ],
  DashboardMeta: [
    'id', 'updatedAt', 'totalUsers', 'pendingRequests', 'totalScreens', 'totalEvents', '_rawJson'
  ]
};

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonOut({
      ok: true,
      app: 'DASHBOARD',
      spreadsheetName: ss.getName(),
      message: 'Aston Inn Mataram Dashboard Spreadsheet Web App aktif.'
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);

    if (SCRIPT_SECRET && String(req.secret || '') !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script Dashboard.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureAllSheets(ss);

    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'DASHBOARD',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const usersList = Array.isArray(payload.users) ? payload.users : [];
      const requestsList = Array.isArray(payload.accessRequests) ? payload.accessRequests : [];
      const screensList = Array.isArray(payload.signageScreens) ? payload.signageScreens : [];
      const eventsList = Array.isArray(payload.signageEvents) ? payload.signageEvents : [];

      const usersCount = replaceActiveAndUpsert(ss, 'Users', usersList, mapUserRow);
      const reqCount = upsertRowsById(ss, 'AccessRequests', requestsList, mapAccessRequestRow);
      const screensCount = replaceActiveAndUpsert(ss, 'SignageScreens', screensList, mapScreenRow);
      const eventsCount = replaceActiveAndUpsert(ss, 'SignageEvents', eventsList, mapEventRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'DashboardMeta', [payload.meta], mapMetaRow)
        : 0;

      return jsonOut({
        ok: true,
        app: 'DASHBOARD',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          Users: usersCount,
          AccessRequests: reqCount,
          SignageScreens: screensCount,
          SignageEvents: eventsCount,
          DashboardMeta: metaCount
        }
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      return jsonOut({
        ok: true,
        app: 'DASHBOARD',
        spreadsheetName: ss.getName(),
        payload: {
          users: readRawJsonRows(ss, 'Users'),
          accessRequests: readRawJsonRows(ss, 'AccessRequests'),
          signageScreens: readRawJsonRows(ss, 'SignageScreens'),
          signageEvents: readRawJsonRows(ss, 'SignageEvents')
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

function ensureAllSheets(ss) {
  const names = Object.keys(SHEET_SCHEMAS);
  for (let i = 0; i < names.length; i++) {
    const name = names[i];
    const headers = SHEET_SCHEMAS[name];
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    } else if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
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

  if (lastRow > 1) {
    const existingIds = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < existingIds.length; i++) {
      const id = String(existingIds[i][0] || '').trim();
      if (id) rowIndexById[id] = i + 2;
    }
  }

  const toAppend = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    const row = mapper(item);
    const id = String(row[0] || '').trim();
    if (!id) continue;
    if (rowIndexById[id]) {
      sheet.getRange(rowIndexById[id], 1, 1, cols).setValues([row]);
    } else {
      toAppend.push(row);
    }
  }

  if (toAppend.length > 0) {
    const start = sheet.getLastRow() + 1;
    sheet.getRange(start, 1, toAppend.length, cols).setValues(toAppend);
  }
  return items.length;
}

function replaceActiveAndUpsert(ss, sheetName, items, mapper) {
  const sheet = ss.getSheetByName(sheetName);
  const headers = SHEET_SCHEMAS[sheetName];
  const cols = headers.length;
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, cols).clearContent();
  }
  if (!Array.isArray(items) || items.length === 0) return 0;
  const rows = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i]) rows.push(mapper(items[i]));
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, cols).setValues(rows);
  }
  return rows.length;
}

function readRawJsonRows(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), SHEET_SCHEMAS[sheetName].length);
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headers = [];
  for (let h = 0; h < headerRow.length; h++) {
    headers.push(String(headerRow[h] || '').trim());
  }
  let rawJsonCol = headers.indexOf('_rawJson');
  if (rawJsonCol === -1) {
    rawJsonCol = SHEET_SCHEMAS[sheetName].length - 1;
  }
  let passwordCol = -1;
  for (let h = 0; h < headers.length; h++) {
    const lower = headers[h].toLowerCase();
    if (lower === 'password' || lower === 'katasandi' || lower === 'kata sandi') {
      passwordCol = h;
      break;
    }
  }
  const usernameCol = headers.indexOf('username');
  const displayNameCol = headers.indexOf('displayName');
  const departmentCol = headers.indexOf('department');
  const whatsappCol = headers.indexOf('whatsappNumber');
  const isActiveCol = headers.indexOf('isActive');

  const rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let obj = null;
    const raw = rawJsonCol >= 0 ? row[rawJsonCol] : '';
    if (raw) {
      try {
        obj = JSON.parse(String(raw));
      } catch (e) {}
    }
    if (!obj && sheetName === 'Users') {
      const uname = usernameCol >= 0 ? String(row[usernameCol] || '').trim() : '';
      if (uname) {
        obj = { username: uname, authType: 'staff', isActive: true, permissions: [] };
      }
    }
    if (!obj) continue;
    if (sheetName === 'Users') {
      if (usernameCol >= 0 && row[usernameCol]) {
        obj.username = String(row[usernameCol]).trim();
      }
      if (displayNameCol >= 0 && row[displayNameCol]) {
        obj.displayName = String(row[displayNameCol]).trim();
      }
      if (departmentCol >= 0 && row[departmentCol]) {
        obj.department = String(row[departmentCol]).trim();
      }
      if (whatsappCol >= 0 && row[whatsappCol]) {
        obj.whatsappNumber = String(row[whatsappCol]).trim();
      }
      if (isActiveCol >= 0 && row[isActiveCol] !== '' && row[isActiveCol] !== null && row[isActiveCol] !== undefined) {
        const activeText = String(row[isActiveCol]).trim().toUpperCase();
        if (activeText === 'AKTIF' || activeText === 'TRUE' || activeText === 'YA') {
          obj.isActive = true;
        } else if (activeText === 'NONAKTIF' || activeText === 'FALSE' || activeText === 'TIDAK') {
          obj.isActive = false;
        }
      }
      if (passwordCol >= 0 && row[passwordCol] !== '' && row[passwordCol] !== null && row[passwordCol] !== undefined) {
        const sheetPwd = String(row[passwordCol]).trim();
        if (sheetPwd) {
          obj.sheetPassword = sheetPwd;
        }
      }
    }
    out.push(obj);
  }
  return out;
}

function mapUserRow(item) {
  const safeCopy = Object.assign({}, item);
  return [
    safeCopy.id || '',
    safeCopy.authType || (safeCopy.username ? 'staff' : 'google'),
    safeCopy.username || '',
    safeCopy.email || '',
    safeCopy.contactEmail || '',
    safeCopy.displayName || '',
    safeCopy.department || '',
    safeCopy.whatsappNumber || '',
    safeCopy.isDepartmentAdmin ? 'YA' : 'TIDAK',
    safeCopy.isActive ? 'AKTIF' : 'NONAKTIF',
    safeCopy.isOwner ? 'OWNER' : '-',
    Array.isArray(safeCopy.permissions) ? safeCopy.permissions.join(', ') : '',
    safeCopy.lastLoginAt || '',
    safeCopy.updatedAt || '',
    JSON.stringify(safeCopy)
  ];
}

function mapAccessRequestRow(item) {
  const safeCopy = Object.assign({}, item);
  return [
    safeCopy.id || '',
    safeCopy.status || 'pending',
    safeCopy.authType || 'staff',
    safeCopy.username || '',
    safeCopy.email || '',
    safeCopy.contactEmail || '',
    safeCopy.displayName || '',
    safeCopy.department || '',
    safeCopy.whatsappNumber || '',
    safeCopy.createdAt || '',
    safeCopy.reviewedAt || '',
    safeCopy.reviewedBy || '',
    safeCopy.rejectReason || '',
    JSON.stringify(safeCopy)
  ];
}

function mapScreenRow(item) {
  return [
    item.id || '',
    item.slug || '',
    item.propertyName || '',
    item.location || '',
    item.screenName || '',
    item.orientation || 'landscape',
    item.fitMode || 'cover',
    item.isEnabled ? 'AKTIF' : 'NONAKTIF',
    item.updatedAt || '',
    JSON.stringify(item)
  ];
}

function mapEventRow(item) {
  return [
    item.id || '',
    item.title || '',
    Array.isArray(item.screenIds) ? item.screenIds.join(', ') : '',
    Number(item.durationSeconds || 8),
    item.transitionType || 'fade',
    item.startDate || '',
    item.endDate || '',
    item.isActive ? 'AKTIF' : 'NONAKTIF',
    Array.isArray(item.mediaItems) ? item.mediaItems.length : 0,
    item.updatedAt || '',
    JSON.stringify(item)
  ];
}

function mapMetaRow(meta) {
  return [
    meta.id || 'dashboard-meta-active',
    meta.updatedAt || new Date().toISOString(),
    Number(meta.totalUsers || 0),
    Number(meta.pendingRequests || 0),
    Number(meta.totalScreens || 0),
    Number(meta.totalEvents || 0),
    JSON.stringify(meta)
  ];
}
