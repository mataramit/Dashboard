/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (TV FLEET / DISPLAYGRID)
 * =========================================================================
 * Pasang script ini di Google Spreadsheet khusus TV:
 * https://docs.google.com/spreadsheets/d/1U25V1Z_CMmbAlmeNYxqgzH1pPJbgd0AZQjo9AwlxPLs/edit
 * URL Deployment aktif:
 * https://script.google.com/macros/s/AKfycbxXB9yXtBi1zcBFsPVR2wu34YWW9djjJqTUQUG4OeNLRnOWRJdJTmttZwDN0pOBJ4rZ/exec
 *
 * Cara Pasang:
 * 1. Buka Google Spreadsheet TV Anda.
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus seluruh kode bawaan di Code.gs lalu tempel kode ini.
 * 4. Jika Anda mengisi Secret Key di menu TV -> Setup TV -> Google Spreadsheet,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tidak memakai secret).
 * 5. Klik Deploy -> New deployment (atau Manage deployments -> Edit -> New version):
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) dan tempel ke Pengaturan Spreadsheet di menu TV -> Setup TV.
 */

const TV_SPREADSHEET_ID = '1U25V1Z_CMmbAlmeNYxqgzH1pPJbgd0AZQjo9AwlxPLs';
const SCRIPT_SECRET = ''; // Opsional: samakan dengan Secret Key di Dashboard TV

const SHEET_SCHEMAS = {
  TvDevices: [
    'id', 'name', 'location', 'floor', 'groupId', 'model', 'osVersion',
    'status', 'connectionMode', 'ipAddress', 'ssid', 'signalPercent',
    'appCount', 'playStoreLocked', 'settingsLocked', 'lastHeartbeat', '_rawJson'
  ],
  TvGroups: [
    'id', 'name', 'floorZone', 'defaultSsid', 'enforceSettingsLock', 'createdAt', '_rawJson'
  ],
  TvSchedules: [
    'id', 'name', 'dashboardTitle', 'targetType', 'active', 'lastPushedAt', '_rawJson'
  ],
  TvAlerts: [
    'id', 'timestamp', 'deviceId', 'deviceName', 'groupName',
    'type', 'severity', 'acknowledged', 'message', '_rawJson'
  ],
  TvLogs: [
    'id', 'timestamp', 'category', 'severity', 'deviceId',
    'actor', 'action', 'details', '_rawJson'
  ],
  TvIntegrations: [
    'id', 'name', 'provider', 'endpointUrl', 'method',
    'status', 'lastSyncAt', '_rawJson'
  ],
  TvMeta: [
    'id', 'updatedAt', 'totalDevices', 'totalGroups', 'totalAlerts', 'totalLogs', '_rawJson'
  ]
};

function getTargetSpreadsheet_() {
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (e) {}
  return SpreadsheetApp.openById(TV_SPREADSHEET_ID);
}

function doGet() {
  try {
    const ss = getTargetSpreadsheet_();
    return jsonOut({
      ok: true,
      app: 'TV',
      spreadsheetName: ss.getName(),
      spreadsheetId: ss.getId(),
      message: 'Aston Inn Mataram TV Fleet Spreadsheet Web App aktif.'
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
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script TV.' });
    }

    const ss = getTargetSpreadsheet_();
    ensureAllSheets(ss);

    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'TV',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const devicesList = Array.isArray(payload.devices) ? payload.devices : [];
      const groupsList = Array.isArray(payload.groups) ? payload.groups : [];
      const schedulesList = Array.isArray(payload.schedules) ? payload.schedules : [];
      const alertsList = Array.isArray(payload.alerts) ? payload.alerts : [];
      const logsList = Array.isArray(payload.logs) ? payload.logs : [];
      const integrationsList = Array.isArray(payload.integrations) ? payload.integrations : [];

      const devicesCount = replaceAllRows(ss, 'TvDevices', devicesList, mapDeviceRow);
      const groupsCount = replaceAllRows(ss, 'TvGroups', groupsList, mapGroupRow);
      const schedulesCount = replaceAllRows(ss, 'TvSchedules', schedulesList, mapScheduleRow);
      const alertsCount = replaceAllRows(ss, 'TvAlerts', alertsList.slice(0, 300), mapAlertRow);
      const logsCount = replaceAllRows(ss, 'TvLogs', logsList.slice(0, 400), mapLogRow);
      const integrationsCount = replaceAllRows(ss, 'TvIntegrations', integrationsList, mapIntegrationRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'TvMeta', [payload.meta], mapMetaRow)
        : 0;

      return jsonOut({
        ok: true,
        app: 'TV',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          TvDevices: devicesCount,
          TvGroups: groupsCount,
          TvSchedules: schedulesCount,
          TvAlerts: alertsCount,
          TvLogs: logsCount,
          TvIntegrations: integrationsCount,
          TvMeta: metaCount
        }
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      return jsonOut({
        ok: true,
        app: 'TV',
        spreadsheetName: ss.getName(),
        payload: {
          devices: readRawJsonRows(ss, 'TvDevices'),
          groups: readRawJsonRows(ss, 'TvGroups'),
          schedules: readRawJsonRows(ss, 'TvSchedules'),
          alerts: readRawJsonRows(ss, 'TvAlerts'),
          logs: readRawJsonRows(ss, 'TvLogs'),
          integrations: readRawJsonRows(ss, 'TvIntegrations')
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

function safeCell_(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val);
  if (s.length > 48000) return s.slice(0, 48000);
  return s;
}

function safeRow_(row) {
  return row.map(safeCell_);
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

function upsertRowsById(ss, sheetName, items, mapper) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const sheet = ss.getSheetByName(sheetName);
  const cols = SHEET_SCHEMAS[sheetName].length;
  const lastRow = sheet.getLastRow();
  const idToIndex = {};
  let existingValues = [];

  if (lastRow > 1) {
    existingValues = sheet.getRange(2, 1, lastRow - 1, cols).getValues();
    for (let i = 0; i < existingValues.length; i++) {
      const existingId = String(existingValues[i][0] || '').trim();
      if (existingId) idToIndex[existingId] = i;
    }
  }

  let updatedExisting = false;
  const toAppend = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || !item.id) continue;
    const id = String(item.id).trim();
    const row = safeRow_(mapper(item));
    if (idToIndex[id] !== undefined) {
      existingValues[idToIndex[id]] = row;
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

function mapDeviceRow(d) {
  const net = (d && d.network) || {};
  const lock = (d && d.lockPolicy) || {};
  const apps = Array.isArray(d && d.installedApps) ? d.installedApps : [];
  return [
    d.id || '',
    d.name || '',
    d.location || '',
    d.floor || '',
    d.groupId || '',
    d.model || '',
    d.osVersion || '',
    d.status || 'offline',
    d.connectionMode || 'real',
    net.ipAddress || '',
    net.ssid || '',
    Number(net.signalPercent || 0),
    apps.length,
    Boolean(lock.blockPlayStore),
    Boolean(lock.settingsLocked),
    d.lastHeartbeat || '',
    JSON.stringify(d)
  ];
}

function mapGroupRow(g) {
  return [
    g.id || '',
    g.name || '',
    g.floorZone || '',
    g.defaultSsid || '',
    Boolean(g.enforceSettingsLock),
    g.createdAt || '',
    JSON.stringify(g)
  ];
}

function mapScheduleRow(s) {
  return [
    s.id || '',
    s.name || '',
    s.dashboardTitle || '',
    s.targetType || '',
    Boolean(s.active),
    s.lastPushedAt || '',
    JSON.stringify(s)
  ];
}

function mapAlertRow(a) {
  return [
    a.id || '',
    a.timestamp || '',
    a.deviceId || '',
    a.deviceName || '',
    a.groupName || '',
    a.type || '',
    a.severity || 'warning',
    Boolean(a.acknowledged),
    a.message || '',
    JSON.stringify(a)
  ];
}

function mapLogRow(l) {
  return [
    l.id || '',
    l.timestamp || '',
    l.category || '',
    l.severity || 'info',
    l.deviceId || '',
    l.actor || '',
    l.action || '',
    l.details || '',
    JSON.stringify(l)
  ];
}

function mapIntegrationRow(i) {
  return [
    i.id || '',
    i.name || '',
    i.provider || '',
    i.endpointUrl || '',
    i.method || 'GET',
    i.status || 'connected',
    i.lastSyncAt || '',
    JSON.stringify(i)
  ];
}

function mapMetaRow(meta) {
  return [
    meta.id || 'tv-meta-active',
    meta.updatedAt || new Date().toISOString(),
    Number(meta.totalDevices || 0),
    Number(meta.totalGroups || 0),
    Number(meta.totalAlerts || 0),
    Number(meta.totalLogs || 0),
    JSON.stringify(meta)
  ];
}
