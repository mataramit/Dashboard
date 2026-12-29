// Ready-to-deploy Google Apps Script templates for separate FO and Meal Google Spreadsheets

function sanitizeJsStringLiteral(value: string): string {
  return JSON.stringify((value || '').trim() || 'GANTI-DENGAN-SECRET-ANDA');
}

export function generateFoAppsScriptCode(secretHint = ''): string {
  const secretLiteral = sanitizeJsStringLiteral(secretHint || 'ASTON-FO-SHEET-2026');
  return `/**
 * ============================================================================
 * ASTON INN MATARAM — GOOGLE APPS SCRIPT PENYIMPANAN MENU FO & WORK ORDER
 * ============================================================================
 * Cara Pasang (1 Spreadsheet khusus FO):
 * 1. Buat Google Spreadsheet baru (mis. "DB Aston FO & WorkOrder").
 * 2. Klik menu Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan lalu tempel seluruh script ini dan tekan Simpan.
 * 4. Pastikan SCRIPT_SECRET di bawah sama dengan Secret Key di Pengaturan FO.
 * 5. Klik Deploy -> New deployment -> Type: Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin Web App URL (/exec) lalu tempel ke menu FO -> Pengaturan -> Spreadsheet.
 */

const SCRIPT_SECRET = ${secretLiteral};

const SHEET_SCHEMAS = {
  FuelLogs: [
    'id', 'submittedAt', 'vehicleName', 'plateNumber', 'fuelTypeName',
    'pricePerLiter', 'previousKm', 'currentKm', 'totalAmountIdr', 'liters',
    'locationLabel', 'latitude', 'longitude', 'receiptDriveUrl',
    'receiptFileName', 'operatorName', 'operatorDepartment', '_rawJson'
  ],
  CarLogs: [
    'id', 'submittedAt', 'vehicleName', 'plateNumber', 'direction',
    'department', 'driverName', 'previousKm', 'currentKm', 'notes', '_rawJson'
  ],
  CarChecklists: [
    'id', 'Timestamp', 'Date', 'Time Check', 'Plat Number', 'Car Type:',
    'Last Service (KM)', 'Next Service (KM)', 'Actual KM', 'Replacement', 'Fuel Meter',
    'Body Check (Inside)', 'Body Check (Outside)',
    'Water (Accu)', 'Water (Radiator)', 'Water (Washer Glass)',
    'Oil (Engine)', 'Oil (Power Steering)', 'Oil (Break)',
    'Tire Condition (Wheel)', 'Tire Condition (Spare Wheel)',
    'Lamp (Main Lamp)', 'Lamp (Sign Lamp L&R)', 'Lamp (Break Lamp)', 'Lamp (Fog Lamp)',
    'Accessories / Doc (STNK)', 'Accessories / Doc (KM Report)', 'Accessories / Doc (Tape Radio)',
    'Accessories / Doc (Air Freshener)', 'Accessories / Doc (Triangle)', 'Accessories / Doc (Umbrella)',
    'Accessories / Doc (Kanebo)', 'Accessories / Doc (Sapu)', 'Accessories / Doc (Trash)',
    'Tool Kit (Hydrolic & Key)', 'Tool Kit (Kunci Pas 10)', 'Tool Kit (Kunci Pas 12)',
    'Tool Kit (Box)', 'Tool Kit (Obeng + / -)', 'Note', 'Picture', 'Inspector', '_rawJson'
  ],
  OfferHandles: [
    'id', 'createdAt', 'updatedAt', 'roomNumber', 'guestName',
    'category', 'department', 'priority', 'status', 'detail',
    'createdByName', 'doneAt', 'acksCount', '_rawJson'
  ],
  WorkOrders: [
    'id', 'createdAt', 'updatedAt', 'department', 'roomNumber',
    'title', 'category', 'priority', 'status', 'detail',
    'statusNote', 'createdByName', 'updatedByName', 'doneAt', '_rawJson'
  ],
  FoHistory: [
    'id', 'timestamp', 'category', 'action', 'summary',
    'actorName', 'actorDepartment', 'relatedId', '_rawJson'
  ],
  FoSettings: [
    'id', 'updatedAt', 'vehiclesCount', 'fuelTypesCount', 'departmentsCount', '_rawJson'
  ]
};

function doGet() {
  return jsonOut({
    ok: true,
    app: 'FO',
    message: 'Aston Inn Mataram FO Spreadsheet Web App aktif. Gunakan POST dari server aplikasi.'
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);

    if (SCRIPT_SECRET && req.secret !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key Spreadsheet FO tidak cocok.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = req.action || 'ping';

    if (action === 'ping') {
      ensureAllSheets(ss);
      return jsonOut({
        ok: true,
        app: 'FO',
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'sync_all') {
      const payload = req.payload || {};
      const syncedCounts = {
        FuelLogs: upsertRows(ss, 'FuelLogs', payload.fuelLogs || [], mapFuelRow),
        CarLogs: upsertRows(ss, 'CarLogs', payload.carLogs || [], mapCarRow),
        CarChecklists: upsertRows(ss, 'CarChecklists', payload.carChecklists || [], mapCarChecklistRow),
        OfferHandles: upsertRows(ss, 'OfferHandles', payload.offerHandles || [], mapOfferRow),
        WorkOrders: upsertRows(ss, 'WorkOrders', payload.workOrders || [], mapWorkOrderRow),
        FoHistory: upsertRows(ss, 'FoHistory', payload.history || [], mapHistoryRow),
        FoSettings: payload.settings ? upsertRows(ss, 'FoSettings', [payload.settings], mapSettingsRow) : 0
      };
      return jsonOut({
        ok: true,
        app: 'FO',
        spreadsheetName: ss.getName(),
        syncedCounts: syncedCounts
      });
    }

    if (action === 'fetch_all') {
      const settingsList = readRawJsonRows(ss, 'FoSettings');
      return jsonOut({
        ok: true,
        app: 'FO',
        spreadsheetName: ss.getName(),
        payload: {
          settings: settingsList.length > 0 ? settingsList[0] : null,
          fuelLogs: readRawJsonRows(ss, 'FuelLogs'),
          carLogs: readRawJsonRows(ss, 'CarLogs'),
          carChecklists: readRawJsonRows(ss, 'CarChecklists'),
          offerHandles: readRawJsonRows(ss, 'OfferHandles'),
          workOrders: readRawJsonRows(ss, 'WorkOrders'),
          history: readRawJsonRows(ss, 'FoHistory')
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

function jsonOut(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureAllSheets(ss) {
  Object.keys(SHEET_SCHEMAS).forEach(function(name) {
    getOrInitSheet(ss, name);
  });
}

function getOrInitSheet(ss, name) {
  const headers = SHEET_SCHEMAS[name];
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertRows(ss, sheetName, items, mapper) {
  if (!Array.isArray(items) || items.length === 0) {
    getOrInitSheet(ss, sheetName);
    return 0;
  }
  const sheet = getOrInitSheet(ss, sheetName);
  const headers = SHEET_SCHEMAS[sheetName];
  const lastRow = sheet.getLastRow();
  const idIndexMap = {};

  if (lastRow > 1) {
    const existingIds = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < existingIds.length; i++) {
      const k = String(existingIds[i][0] || '').trim();
      if (k) idIndexMap[k] = i + 2;
    }
  }

  const rowsToAppend = [];
  for (let i = 0; i < items.length; i++) {
    const row = mapper(items[i]);
    if (!row || !row[0]) continue;
    const rowId = String(row[0]);
    if (idIndexMap[rowId]) {
      sheet.getRange(idIndexMap[rowId], 1, 1, headers.length).setValues([row]);
    } else {
      rowsToAppend.push(row);
    }
  }

  if (rowsToAppend.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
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

function mapFuelRow(item) {
  return [
    item.id || '',
    item.submittedAt || '',
    item.vehicleName || '',
    item.plateNumber || '',
    item.fuelTypeName || '',
    Number(item.pricePerLiter || 0),
    Number(item.previousKm || 0),
    Number(item.currentKm || 0),
    Number(item.totalAmountIdr || 0),
    Number(item.liters || 0),
    item.locationLabel || '',
    item.latitude != null ? item.latitude : '',
    item.longitude != null ? item.longitude : '',
    item.receiptDriveUrl || '',
    item.receiptFileName || '',
    item.operatorName || '',
    item.operatorDepartment || '',
    JSON.stringify(item)
  ];
}

function mapCarRow(item) {
  return [
    item.id || '',
    item.submittedAt || '',
    item.vehicleName || '',
    item.plateNumber || '',
    item.direction || '',
    item.department || '',
    item.driverName || '',
    Number(item.previousKm || 0),
    Number(item.currentKm || 0),
    item.notes || '',
    JSON.stringify(item)
  ];
}

function mapCarChecklistRow(item) {
  const it = item.items || {};
  const d = item.checkDate ? String(item.checkDate).split('-') : [];
  const csvDate = d.length === 3 ? (Number(d[1]) + '/' + Number(d[2]) + '/' + d[0]) : (item.checkDate || '');
  return [
    item.id || '',
    item.submittedAt || '',
    csvDate,
    item.timeCheck || '',
    item.plateNumber || '',
    item.carType || '',
    Number(item.lastServiceKm || 0),
    Number(item.nextServiceKm || 0),
    Number(item.actualKm || 0),
    item.replacement || '',
    item.fuelMeter || '',
    it.bodyInside || 'Good',
    it.bodyOutside || 'Good',
    it.waterAccu || 'Good',
    it.waterRadiator || 'Good',
    it.waterWasherGlass || 'Good',
    it.oilEngine || 'Good',
    it.oilPowerSteering || 'Good',
    it.oilBreak || 'Good',
    it.tireWheel || 'Good',
    it.tireSpareWheel || 'Good',
    it.lampMain || 'Good',
    it.lampSignLR || 'Good',
    it.lampBreak || 'Good',
    it.lampFog || 'Good',
    it.accStnk || 'Good',
    it.accKmReport || 'Good',
    it.accTapeRadio || 'Good',
    it.accAirFreshener || 'Good',
    it.accTriangle || 'Good',
    it.accUmbrella || 'Good',
    it.accKanebo || 'Good',
    it.accSapu || 'Good',
    it.accTrash || 'Good',
    it.toolHydrolicKey || 'Good',
    it.toolKunciPas10 || 'Good',
    it.toolKunciPas12 || 'Good',
    it.toolBox || 'Good',
    it.toolObeng || 'Good',
    item.note || '',
    item.pictureDriveUrl || '',
    item.inspectorName || '',
    JSON.stringify(item)
  ];
}

function mapOfferRow(item) {
  return [
    item.id || '',
    item.createdAt || '',
    item.updatedAt || '',
    item.roomNumber || '',
    item.guestName || '',
    item.category || '',
    item.department || '',
    item.priority || '',
    item.status || '',
    item.detail || '',
    item.createdByName || '',
    item.doneAt || '',
    Array.isArray(item.acks) ? item.acks.length : 0,
    JSON.stringify(item)
  ];
}

function mapWorkOrderRow(item) {
  return [
    item.id || '',
    item.createdAt || '',
    item.updatedAt || '',
    item.department || '',
    item.roomNumber || '',
    item.title || '',
    item.category || '',
    item.priority || '',
    item.status || '',
    item.detail || '',
    item.statusNote || '',
    item.createdByName || '',
    item.updatedByName || '',
    item.doneAt || '',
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
    item.actorName || '',
    item.actorDepartment || '',
    item.relatedId || '',
    JSON.stringify(item)
  ];
}

function mapSettingsRow(settings) {
  return [
    'fo-settings-active',
    settings.updatedAt || new Date().toISOString(),
    Array.isArray(settings.vehicles) ? settings.vehicles.length : 0,
    Array.isArray(settings.fuelTypes) ? settings.fuelTypes.length : 0,
    Array.isArray(settings.departments) ? settings.departments.length : 0,
    JSON.stringify(settings)
  ];
}
`;
}

export function generateMealAppsScriptCode(secretHint = ''): string {
  const secretLiteral = sanitizeJsStringLiteral(secretHint || 'ASTON-MEAL-SHEET-2026');
  return `/**
 * ============================================================================
 * ASTON INN MATARAM — GOOGLE APPS SCRIPT PENYIMPANAN MENU MEAL & KANTIN
 * ============================================================================
 * Cara Pasang (1 Spreadsheet khusus Meal):
 * 1. Buat Google Spreadsheet baru (mis. "DB Aston Meal & Kantin").
 * 2. Klik menu Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan lalu tempel seluruh script ini dan tekan Simpan.
 * 4. Pastikan SCRIPT_SECRET di bawah sama dengan Secret Key di Pengaturan HR Meal.
 * 5. Klik Deploy -> New deployment -> Type: Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin Web App URL (/exec) lalu tempel ke menu Meal -> Pengaturan HR -> Spreadsheet.
 */

const SCRIPT_SECRET = ${secretLiteral};

const SHEET_SCHEMAS = {
  MealAttendances: [
    'id', 'mealDate', 'mealTime', 'scannedAt', 'staffName',
    'department', 'sectionName', 'qrVersion', 'status',
    'editedAt', 'editedBy', 'editReason', '_rawJson'
  ],
  MealSections: [
    'id', 'sortOrder', 'name', 'startTime', 'endTime', 'isActive', '_rawJson'
  ],
  FeedbackCampaigns: [
    'id', 'title', 'isActive', 'deployedAt', 'deployedBy',
    'closedAt', 'closedBy', 'questionsCount', '_rawJson'
  ],
  FeedbackSubmissions: [
    'id', 'submittedAt', 'campaignId', 'userName', 'department',
    'answersSummary', '_rawJson'
  ],
  MealHistory: [
    'id', 'timestamp', 'category', 'action', 'summary',
    'reason', 'actorName', 'actorDepartment', 'relatedId', '_rawJson'
  ],
  MealMeta: [
    'id', 'updatedAt', 'qrVersion', 'feedbackQuestionsCount', '_rawJson'
  ]
};

function doGet() {
  return jsonOut({
    ok: true,
    app: 'MEAL',
    message: 'Aston Inn Mataram Meal Spreadsheet Web App aktif. Gunakan POST dari server aplikasi.'
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);

    if (SCRIPT_SECRET && req.secret !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key Spreadsheet Meal tidak cocok.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = req.action || 'ping';

    if (action === 'ping') {
      ensureAllSheets(ss);
      return jsonOut({
        ok: true,
        app: 'MEAL',
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'sync_all') {
      const payload = req.payload || {};
      const attCount = upsertRows(ss, 'MealAttendances', payload.attendances || [], mapAttendanceRow);
      markDeletedAttendances(ss, payload.deletedAttendances || []);

      const syncedCounts = {
        MealAttendances: attCount,
        MealSections: upsertRows(ss, 'MealSections', payload.sections || [], mapSectionRow),
        FeedbackCampaigns: upsertRows(ss, 'FeedbackCampaigns', payload.feedbackCampaigns || [], mapCampaignRow),
        FeedbackSubmissions: upsertRows(ss, 'FeedbackSubmissions', payload.feedbackSubmissions || [], mapSubmissionRow),
        MealHistory: upsertRows(ss, 'MealHistory', payload.history || [], mapHistoryRow),
        MealMeta: upsertRows(ss, 'MealMeta', [{
          id: 'meal-meta-active',
          updatedAt: new Date().toISOString(),
          qrVersion: payload.qrVersion || 1,
          feedbackQuestions: payload.feedbackQuestions || []
        }], mapMetaRow)
      };

      return jsonOut({
        ok: true,
        app: 'MEAL',
        spreadsheetName: ss.getName(),
        syncedCounts: syncedCounts
      });
    }

    if (action === 'fetch_all') {
      const metaRows = readRawJsonRows(ss, 'MealMeta');
      const meta = metaRows.length > 0 ? metaRows[0] : {};
      const activeAttendances = readRawJsonRows(ss, 'MealAttendances').filter(function(r) {
        return r && !r._deleted;
      });
      return jsonOut({
        ok: true,
        app: 'MEAL',
        spreadsheetName: ss.getName(),
        payload: {
          sections: readRawJsonRows(ss, 'MealSections'),
          attendances: activeAttendances,
          feedbackQuestions: Array.isArray(meta.feedbackQuestions) ? meta.feedbackQuestions : [],
          feedbackCampaigns: readRawJsonRows(ss, 'FeedbackCampaigns'),
          feedbackSubmissions: readRawJsonRows(ss, 'FeedbackSubmissions'),
          history: readRawJsonRows(ss, 'MealHistory')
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

function jsonOut(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureAllSheets(ss) {
  Object.keys(SHEET_SCHEMAS).forEach(function(name) {
    getOrInitSheet(ss, name);
  });
}

function getOrInitSheet(ss, name) {
  const headers = SHEET_SCHEMAS[name];
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertRows(ss, sheetName, items, mapper) {
  if (!Array.isArray(items) || items.length === 0) {
    getOrInitSheet(ss, sheetName);
    return 0;
  }
  const sheet = getOrInitSheet(ss, sheetName);
  const headers = SHEET_SCHEMAS[sheetName];
  const lastRow = sheet.getLastRow();
  const idIndexMap = {};

  if (lastRow > 1) {
    const existingIds = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < existingIds.length; i++) {
      const k = String(existingIds[i][0] || '').trim();
      if (k) idIndexMap[k] = i + 2;
    }
  }

  const rowsToAppend = [];
  for (let i = 0; i < items.length; i++) {
    const row = mapper(items[i]);
    if (!row || !row[0]) continue;
    const rowId = String(row[0]);
    if (idIndexMap[rowId]) {
      sheet.getRange(idIndexMap[rowId], 1, 1, headers.length).setValues([row]);
    } else {
      rowsToAppend.push(row);
    }
  }

  if (rowsToAppend.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
  return items.length;
}

function markDeletedAttendances(ss, deletedItems) {
  if (!Array.isArray(deletedItems) || deletedItems.length === 0) return;
  const sheet = ss.getSheetByName('MealAttendances');
  if (!sheet || sheet.getLastRow() <= 1) return;

  const lastRow = sheet.getLastRow();
  const cols = SHEET_SCHEMAS.MealAttendances.length;
  const data = sheet.getRange(2, 1, lastRow - 1, cols).getValues();
  const deletedMap = {};
  for (let i = 0; i < deletedItems.length; i++) {
    const d = deletedItems[i];
    if (d && d.id) deletedMap[String(d.id)] = d;
  }

  for (let r = 0; r < data.length; r++) {
    const id = String(data[r][0] || '').trim();
    const del = deletedMap[id];
    if (del && data[r][8] !== 'DELETED') {
      data[r][8] = 'DELETED';
      data[r][9] = del.deletedAt || '';
      data[r][10] = del.deletedBy || '';
      data[r][11] = del.reason || '';
      data[r][12] = JSON.stringify({ id: id, _deleted: true, reason: del.reason || '' });
      sheet.getRange(r + 2, 1, 1, cols).setValues([data[r]]);
    }
  }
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

function mapAttendanceRow(item) {
  return [
    item.id || '',
    item.mealDate || '',
    item.mealTime || '',
    item.scannedAt || '',
    item.staffName || '',
    item.department || '',
    item.sectionName || '',
    Number(item.qrVersion || 1),
    item.editedAt ? 'EDITED' : 'ACTIVE',
    item.editedAt || '',
    item.editedBy || '',
    item.editReason || '',
    JSON.stringify(item)
  ];
}

function mapSectionRow(item) {
  return [
    item.id || '',
    Number(item.sortOrder || 0),
    item.name || '',
    item.startTime || '',
    item.endTime || '',
    item.isActive ? 'AKTIF' : 'NONAKTIF',
    JSON.stringify(item)
  ];
}

function mapCampaignRow(item) {
  return [
    item.id || '',
    item.title || '',
    item.isActive ? 'AKTIF' : 'DITUTUP',
    item.deployedAt || '',
    item.deployedBy || '',
    item.closedAt || '',
    item.closedBy || '',
    Array.isArray(item.questions) ? item.questions.length : 0,
    JSON.stringify(item)
  ];
}

function mapSubmissionRow(item) {
  const summary = Array.isArray(item.answers)
    ? item.answers.map(function(a) {
        const val = a.type === 'rating'
          ? (a.ratingValue + '/5')
          : (a.type === 'yes_no' ? String(a.yesNoValue || '').toUpperCase() : (a.textValue || ''));
        return a.questionPrompt + ': ' + val;
      }).join(' | ')
    : '';
  return [
    item.id || '',
    item.submittedAt || '',
    item.campaignId || '',
    item.userName || '',
    item.department || '',
    summary,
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
  return [
    meta.id || 'meal-meta-active',
    meta.updatedAt || new Date().toISOString(),
    Number(meta.qrVersion || 1),
    Array.isArray(meta.feedbackQuestions) ? meta.feedbackQuestions.length : 0,
    JSON.stringify(meta)
  ];
}
`;
}

/**
 * Google Apps Script khusus untuk Google Spreadsheet Menu MOD (Manager on Duty).
 * Sheet yang dikelola terpisah dari FO maupun Meal:
 * - ModSubmissions
 * - ModTargets
 * - ModHistory
 * - ModMeta
 */
export function generateModAppsScriptCode(secretHint = ''): string {
  const cleanSecret = (secretHint || '').trim();
  const secretLiteral = cleanSecret ? sanitizeJsStringLiteral(cleanSecret) : "''";
  return `/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (MOD REPORT)
 * ===============================================================
 * Pasang script ini di Google Spreadsheet BARU yang terpisah khusus untuk Menu MOD
 * agar tidak bercampur dan tidak memenuhi Spreadsheet FO atau Meal.
 * Web App Deployment URL aktif:
 * https://script.google.com/macros/s/AKfycby2hfJVhPnNcDwIj2ic_FegI56hMHcYZQom_n-Hb7UyqghaaPbbs_bRTYvEW_RhvjKN/exec
 *
 * Cara Pasang:
 * 1. Buat Google Spreadsheet baru (misal: "DB MOD Report - Aston Inn Mataram").
 * 2. Buka Extensions -> Apps Script.
 * 3. Hapus seluruh isi Code.gs dan tempel kode ini.
 * 4. Jika Anda memakai Secret Key di Pengaturan MOD, isi SCRIPT_SECRET di bawah.
 * 5. Klik Deploy -> New deployment (atau Manage deployments -> Edit -> New version):
 *    - Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL /exec lalu tempel di menu Pengaturan MOD -> Penyimpanan Spreadsheet.
 */

const SCRIPT_SECRET = ${secretLiteral}; // Opsional: samakan dengan Secret Key di Pengaturan MOD

const SHEET_SCHEMAS = {
  ModSubmissions: [
    'id', 'reportDate', 'sectionId', 'sectionTitle', 'subSectionId', 'subNo',
    'subTitle', 'staffName', 'staffDepartment', 'submittedTimeWita',
    'submittedAt', 'verificationMethod', 'verificationSummary', 'answersSummary', 'rawJson'
  ],
  ModTargets: [
    'subSectionId', 'subNo', 'sectionId', 'verificationType', 'targetLabel',
    'targetDescription', 'expectedCode', 'qrVersion', 'referenceImageUrl', 'updatedAt', 'updatedBy', 'rawJson'
  ],
  ModSchedules: [
    'date', 'assignedUserKey', 'assignedUserName', 'assignedDepartment', 'updatedAt', 'updatedBy', 'rawJson'
  ],
  ModHistory: [
    'id', 'timestamp', 'category', 'action', 'summary',
    'reason', 'actorName', 'actorDepartment', 'relatedId', 'rawJson'
  ],
  ModMeta: ['id', 'updatedAt', 'totalSubmissions', 'totalTargets', 'rawJson']
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);

    if (SCRIPT_SECRET && String(req.secret || '') !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script MOD.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureAllSheets(ss);

    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'MOD',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const subCount = upsertRowsById(ss, 'ModSubmissions', payload.submissions || [], mapSubmissionRow);
      const tgtCount = upsertRowsById(ss, 'ModTargets', payload.targets || [], mapTargetRow);
      const schedCount = upsertRowsById(ss, 'ModSchedules', payload.schedules || [], mapScheduleRow);
      const histCount = upsertRowsById(ss, 'ModHistory', payload.history || [], mapHistoryRow);
      const metaCount = payload.meta ? upsertRowsById(ss, 'ModMeta', [payload.meta], mapMetaRow) : 0;
      return jsonOut({
        ok: true,
        app: 'MOD',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          ModSubmissions: subCount,
          ModTargets: tgtCount,
          ModSchedules: schedCount,
          ModHistory: histCount,
          ModMeta: metaCount
        }
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      const metaRows = readRawJsonRows(ss, 'ModMeta');
      const meta = metaRows.length > 0 ? metaRows[0] : {};
      return jsonOut({
        ok: true,
        app: 'MOD',
        spreadsheetName: ss.getName(),
        payload: {
          sections: Array.isArray(meta.sections) ? meta.sections : [],
          submissions: readRawJsonRows(ss, 'ModSubmissions'),
          targets: readRawJsonRows(ss, 'ModTargets'),
          schedules: readRawJsonRows(ss, 'ModSchedules'),
          history: readRawJsonRows(ss, 'ModHistory')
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

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonOut({
      ok: true,
      app: 'Aston Inn Mataram MOD Storage',
      spreadsheetName: ss.getName()
    });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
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

function formatAnswersSummary(answers) {
  if (!answers || typeof answers !== 'object') return '';
  const keys = Object.keys(answers);
  const parts = [];
  for (let i = 0; i < keys.length; i++) {
    const entry = answers[keys[i]];
    if (!entry) continue;
    if (entry.yesNo) {
      parts.push(keys[i] + '=' + String(entry.yesNo).toUpperCase() + (entry.remark ? ' (' + entry.remark + ')' : ''));
    } else if (entry.textValue) {
      parts.push(keys[i] + '=' + entry.textValue);
    } else if (entry.photoUrl) {
      parts.push(keys[i] + '=PHOTO');
    }
  }
  return parts.join(' | ').slice(0, 1200);
}

function mapSubmissionRow(item) {
  return [
    item.id || '',
    item.reportDate || '',
    item.sectionId || '',
    item.sectionTitle || '',
    item.subSectionId || '',
    Number(item.subNo || 0),
    item.subTitle || '',
    item.staffName || '',
    item.staffDepartment || '',
    item.submittedTimeWita || '',
    item.submittedAt || '',
    item.verificationMethod || '',
    item.verificationSummary || '',
    formatAnswersSummary(item.answers),
    JSON.stringify(item)
  ];
}

function mapTargetRow(item) {
  return [
    item.subSectionId || '',
    Number(item.subNo || 0),
    item.sectionId || '',
    item.verificationType || 'photo',
    item.targetLabel || '',
    item.targetDescription || '',
    item.expectedCode || '',
    Number(item.qrVersion || 1),
    item.referenceImageUrl || '',
    item.updatedAt || '',
    item.updatedBy || '',
    JSON.stringify(item)
  ];
}

function mapScheduleRow(item) {
  return [
    item.date || '',
    item.assignedUserKey || '',
    item.assignedUserName || '',
    item.assignedDepartment || '',
    item.updatedAt || '',
    item.updatedBy || '',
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
    const compactMeta = Object.assign({}, meta);
    delete compactMeta.sections;
    rawMeta = JSON.stringify(compactMeta);
  }
  return [
    meta.id || 'mod-meta-active',
    meta.updatedAt || new Date().toISOString(),
    Number(meta.totalSubmissions || 0),
    Number(meta.totalTargets || 0),
    rawMeta
  ];
}
`;
}

/**
 * Google Apps Script khusus untuk Google Spreadsheet Dashboard Utama:
 * Mengelola Users, AccessRequests, SalesCalls (+ Auto-Upload Foto ke Google Drive), SignageScreens, SignageEvents, dan DashboardMeta.
 * Catatan keamanan: password hash / salt TIDAK dikirim atau disimpan ke Google Sheet.
 */
export function generateDashboardAppsScriptCode(secretHint = ''): string {
  const cleanSecret = (secretHint || '').trim();
  const secretLiteral = cleanSecret ? sanitizeJsStringLiteral(cleanSecret) : "''";
  return `/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (DASHBOARD, USERS & SALES CALL)
 * =====================================================================
 * Pasang script ini di Google Spreadsheet khusus Dashboard:
 * https://docs.google.com/spreadsheets/d/1bKPdzXC_-SwzXdgQ401hHCKgcQO5R-1NnG0a0COf490/edit
 * Web App Deployment URL aktif:
 * https://script.google.com/macros/s/AKfycbw6DrITPYbQW3rGknzUlhC1h7yAkfyydah3TFoI5aH9GO6bjQ6CC-zt4ps8ix0NwCPvrA/exec
 *
 * Cara Pasang / Perbarui:
 * 1. Buka Google Spreadsheet Dashboard Anda.
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus seluruh kode bawaan di Code.gs lalu tempel kode ini.
 * 4. Jika Anda mengisi Secret Key di menu Pengguna -> Spreadsheet Dashboard,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tidak memakai secret).
 * 5. Klik Deploy -> Manage deployments -> ikon pensil (Edit) -> Version: New version -> Deploy
 *    (atau New deployment -> Web app -> Execute as: Me -> Who has access: Anyone).
 *    Saat diminta izin Google Drive, klik Allow agar foto Sales Call otomatis masuk ke Drive.
 */

const SCRIPT_SECRET = ${secretLiteral}; // Opsional: samakan dengan Secret Key di Dashboard
const SALES_DRIVE_FOLDER_NAME = 'Aston Inn Mataram - Sales Call Photos';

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
  SalesCalls: [
    'id', 'capturedTimeWita', 'salesName', 'salesDepartment', 'clientLocation',
    'contactPerson', 'latitude', 'longitude', 'gpsAccuracyMeters', 'gpsAddress',
    'notes', 'driveFileId', 'driveUrl', 'photoId', 'createdAt', '_rawJson'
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
        app: 'DASHBOARD',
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
        app: 'DASHBOARD',
        spreadsheetName: ss.getName()
      });
    }

    if (action === 'sync_all') {
      const usersList = Array.isArray(payload.users) ? payload.users : [];
      const requestsList = Array.isArray(payload.accessRequests) ? payload.accessRequests : [];
      const screensList = Array.isArray(payload.signageScreens) ? payload.signageScreens : [];
      const eventsList = Array.isArray(payload.signageEvents) ? payload.signageEvents : [];
      const hasSalesPayload = Array.isArray(payload.salesCalls);
      const salesListRaw = hasSalesPayload ? payload.salesCalls : [];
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

      const usersCount = replaceActiveAndUpsert(ss, 'Users', usersList, mapUserRow);
      const reqCount = upsertRowsById(ss, 'AccessRequests', requestsList, mapAccessRequestRow);
      const screensCount = replaceActiveAndUpsert(ss, 'SignageScreens', screensList, mapScreenRow);
      const eventsCount = replaceActiveAndUpsert(ss, 'SignageEvents', eventsList, mapEventRow);
      const salesCount = hasSalesPayload
        ? replaceActiveAndUpsert(ss, 'SalesCalls', salesList, mapSalesCallRow)
        : 0;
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
          SalesCalls: salesCount,
          SignageScreens: screensCount,
          SignageEvents: eventsCount,
          DashboardMeta: metaCount
        },
        payload: {
          uploadedDrivePhotos: uploadedDrivePhotos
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
          salesCalls: readRawJsonRows(ss, 'SalesCalls'),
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

/**
 * Replaces snapshot sheet contents cleanly so deleted users/screens/events
 * are not resurrected on restore, while preserving row 1 headers.
 */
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
    safeCopy.authType || 'staff',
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

function mapSalesCallRow(item) {
  return [
    item.id || '',
    item.capturedTimeWita || '',
    item.salesName || '',
    item.salesDepartment || '',
    item.clientLocation || '',
    item.contactPerson || '',
    item.latitude !== null && item.latitude !== undefined ? item.latitude : '',
    item.longitude !== null && item.longitude !== undefined ? item.longitude : '',
    item.gpsAccuracyMeters !== null && item.gpsAccuracyMeters !== undefined ? item.gpsAccuracyMeters : '',
    item.gpsAddress || '',
    item.notes || '',
    item.driveFileId || '',
    item.driveUrl || '',
    item.photoId || '',
    item.createdAt || '',
    JSON.stringify(item)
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
  const cleanBase64 = String(photoBase64).replace(/^data:[^;]+;base64,/, '').replace(/\\s+/g, '');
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
`;
}

/**
 * Google Apps Script khusus untuk Google Spreadsheet Housekeeping (HK Public Area):
 * Mengelola HkPaSubmissions (+ Auto-Upload Foto ke Google Drive), HkPaApprovals, HkPaAreas, HkHistory, dan HkMeta.
 */
export function generateHkAppsScriptCode(secretHint = ''): string {
  const cleanSecret = (secretHint || '').trim();
  const secretLiteral = cleanSecret ? sanitizeJsStringLiteral(cleanSecret) : "''";
  return `/**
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
const SCRIPT_SECRET = ${secretLiteral}; // Opsional: samakan dengan Secret Key di Pengaturan HK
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
  const cleanBase64 = String(photoBase64).replace(/^data:[^;]+;base64,/, '').replace(/\\s+/g, '');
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
`;
}

export function generateTvAppsScriptCode(): string {
  return `/**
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
`;
}

export function generateFinanceAppsScriptCode(secretHint = ''): string {
  const secretLine = secretHint.trim()
    ? `const SCRIPT_SECRET = ${JSON.stringify(secretHint.trim())};`
    : `const SCRIPT_SECRET = ''; // Opsional: samakan dengan Secret Key di Pengaturan Finance FB Store`;
  return `/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (FINANCE - FB STORE)
 * =====================================================================
 * Simpan database Artikel F&B, Barang Masuk, Barang Keluar, dan Audit Adjustment
 * di Google Spreadsheet terpisah.
 *
 * Cara Pasang:
 * 1. Buat Google Spreadsheet baru (mis. "Database Finance FB Store").
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus kode bawaan di Code.gs lalu tempel seluruh script ini.
 * 4. Klik Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 * 5. Salin URL Web App (/exec) lalu tempel ke Finance -> FB Store -> Pengaturan.
 */

const FINANCE_SPREADSHEET_ID = '1MwNFzoq1eG1eyamZpY5NM5oeEoj1ggv90CiGEVQ522w';
${secretLine}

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
  if (FINANCE_SPREADSHEET_ID) return SpreadsheetApp.openById(FINANCE_SPREADSHEET_ID);
  throw new Error('Spreadsheet tidak ditemukan. Pasang dari Extensions -> Apps Script di Google Spreadsheet Finance.');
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
      return jsonOut({ ok: false, error: 'Secret key tidak cocok.' });
    }
    const ss = getTargetSpreadsheet_();
    ensureAllSheets(ss);
    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({ ok: true, app: 'FINANCE_FB', spreadsheetName: ss.getName(), spreadsheetId: ss.getId() });
    }
    if (action === 'sync_all') {
      const articles = Array.isArray(payload.articles) ? payload.articles : [];
      const movements = Array.isArray(payload.movements) ? payload.movements : [];
      const articlesCount = replaceAllRows(ss, 'FbArticles', articles, mapArticleRow);
      const movementsCount = replaceAllRows(ss, 'FbMovements', movements.slice(0, 2000), mapMovementRow);
      const metaCount = payload.meta ? upsertRowsById(ss, 'FbMeta', [payload.meta], mapMetaRow) : 0;
      return jsonOut({ ok: true, app: 'FINANCE_FB', spreadsheetName: ss.getName(), counts: { articles: articlesCount, movements: movementsCount, meta: metaCount } });
    }
    if (action === 'pull_all') {
      return jsonOut({
        ok: true,
        app: 'FINANCE_FB',
        spreadsheetName: ss.getName(),
        data: {
          articles: readRowsAsObjects(ss, 'FbArticles'),
          movements: readRowsAsObjects(ss, 'FbMovements')
        }
      });
    }
    if (action === 'delete_article') {
      return jsonOut({ ok: true, deleted: deleteRowById(ss, 'FbArticles', String(payload.id || '')) });
    }
    if (action === 'delete_movement') {
      return jsonOut({ ok: true, deleted: deleteRowById(ss, 'FbMovements', String(payload.id || '')) });
    }
    return jsonOut({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

function mapArticleRow(item) {
  return [
    safeStr(item.id), safeStr(item.sku), safeStr(item.name), safeStr(item.category), safeStr(item.unit),
    safeNum(item.currentStock), safeNum(item.minStock), safeNum(item.unitCost),
    item.active === false ? 'FALSE' : 'TRUE',
    safeStr(item.createdAt), safeStr(item.updatedAt), safeStr(item.updatedBy), JSON.stringify(item)
  ];
}

function mapMovementRow(item) {
  return [
    safeStr(item.id), safeStr(item.movementDate), safeStr(item.movementTimeWita), safeStr(item.type),
    safeStr(item.articleId), safeStr(item.skuSnapshot), safeStr(item.nameSnapshot), safeStr(item.unitSnapshot),
    safeNum(item.qty), safeNum(item.beforeStock), safeNum(item.afterStock),
    safeStr(item.referenceNo), safeStr(item.department), safeStr(item.note),
    safeStr(item.actorName), safeStr(item.actorDepartment), safeStr(item.createdAt), JSON.stringify(item)
  ];
}

function mapMetaRow(item) {
  return [
    safeStr(item.id || 'finance-fb-meta'), safeStr(item.updatedAt),
    safeNum(item.totalArticles), safeNum(item.totalMovements),
    safeNum(item.totalInCount), safeNum(item.totalOutCount), safeNum(item.totalAdjustments), JSON.stringify(item)
  ];
}

function ensureAllSheets(ss) {
  Object.keys(SHEET_SCHEMAS).forEach(function (name) { ensureSheetWithHeader(ss, name, SHEET_SCHEMAS[name]); });
}

function ensureSheetWithHeader(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  const lastCol = Math.max(sheet.getLastColumn(), headers.length);
  const firstRow = sheet.getLastRow() >= 1 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  if (!headers.every(function (h, i) { return String(firstRow[i] || '') === h; })) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function replaceAllRows(ss, sheetName, items, mapperFn) {
  const headers = SHEET_SCHEMAS[sheetName];
  const sheet = ensureSheetWithHeader(ss, sheetName, headers);
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).clearContent();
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
    else { sheet.appendRow(row); idToRow[id] = sheet.getLastRow(); }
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
    if (String(ids[i][0] || '').trim() === target) { sheet.deleteRow(i + 2); return true; }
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
    if (rawIdx >= 0 && row[rawIdx]) { try { out.push(JSON.parse(String(row[rawIdx]))); return; } catch (e) {} }
    const id = String(row[0] || '').trim();
    if (!id) return;
    const obj = {};
    headers.forEach(function (h, i) { if (h !== '_rawJson') obj[h] = row[i]; });
    out.push(obj);
  });
  return out;
}

function safeStr(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  return /^[=+\\-@\\t\\r]/.test(s) ? "'" + s : s;
}

function safeNum(val) {
  const n = Number(val);
  return isFinite(n) ? n : 0;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
}

/**
 * Google Apps Script khusus untuk Google Spreadsheet FO -> Key Card Inventory.
 * Sheet yang dikelola terpisah:
 * - FO_Card_Logs
 * - FO_Card_Daily_7D
 * - FO_Card_Meta
 */
export function generateFoCardAppsScriptCode(secretHint = ''): string {
  const cleanSecret = (secretHint || '').trim();
  const secretLiteral = cleanSecret ? sanitizeJsStringLiteral(cleanSecret) : "''";
  return `/**
 * ASTON INN MATARAM - DEDICATED GOOGLE APPS SCRIPT (FO - KEY CARD INVENTORY)
 * ==========================================================================
 * Spreadsheet:
 * https://docs.google.com/spreadsheets/d/1DlBvJgYpUIiQcZP4wIT6Fk4HtyM4Bm_8ywbS5YkyV0w/edit?usp=sharing
 * Web App URL:
 * https://script.google.com/macros/s/AKfycbzNuiqag69U3kaK3X8oeFqa_JnOWDd1exyoO-2_AhVTnIi2h-zFwik3Rlo0TNtrelM/exec
 *
 * Cara Pasang:
 * 1. Buka Google Spreadsheet di atas.
 * 2. Klik Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan di Code.gs lalu tempel seluruh kode ini.
 * 4. Jika mengisi Secret Key di menu FO -> Pengaturan (bagian FO Card),
 *    samakan konstanta SCRIPT_SECRET di bawah (kosongkan jika tidak memakai secret).
 * 5. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) lalu tempel ke menu FO -> Pengaturan -> 8B. Google Sheet FO Card.
 */

const FO_CARD_SPREADSHEET_ID = '1DlBvJgYpUIiQcZP4wIT6Fk4HtyM4Bm_8ywbS5YkyV0w';
const SCRIPT_SECRET = ${secretLiteral};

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
  if (FO_CARD_SPREADSHEET_ID) return SpreadsheetApp.openById(FO_CARD_SPREADSHEET_ID);
  throw new Error('Spreadsheet tidak ditemukan.');
}

function doGet() {
  try {
    const ss = getTargetSpreadsheet_();
    return jsonOut({ ok: true, app: 'FO_CARD', spreadsheetName: ss.getName(), spreadsheetId: ss.getId() });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    if (SCRIPT_SECRET && String(req.secret || '') !== SCRIPT_SECRET) {
      return jsonOut({ ok: false, error: 'Secret key tidak cocok dengan Apps Script FO Card.' });
    }
    const ss = getTargetSpreadsheet_();
    ensureAllSheets(ss);
    const action = String(req.action || '').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({ ok: true, app: 'FO_CARD', spreadsheetName: ss.getName(), spreadsheetId: ss.getId() });
    }
    if (action === 'sync_all') {
      const logsList = Array.isArray(payload.cardLogs) ? payload.cardLogs : [];
      const dailyList = Array.isArray(payload.dailyStats) ? payload.dailyStats : [];
      const logsCount = replaceAllRows(ss, 'FO_Card_Logs', logsList.slice(0, 2000), mapCardLogRow);
      const dailyCount = replaceAllRows(ss, 'FO_Card_Daily_7D', dailyList, mapDailyRow);
      const metaCount = payload.meta ? upsertRowsById(ss, 'FO_Card_Meta', [payload.meta], mapMetaRow) : 0;
      return jsonOut({
        ok: true, app: 'FO_CARD', spreadsheetName: ss.getName(), spreadsheetId: ss.getId(),
        syncedCounts: { FO_Card_Logs: logsCount, FO_Card_Daily_7D: dailyCount, FO_Card_Meta: metaCount }
      });
    }
    if (action === 'pull_all' || action === 'fetch_all') {
      const metaRows = readRowsAsObjects(ss, 'FO_Card_Meta');
      return jsonOut({
        ok: true, app: 'FO_CARD', spreadsheetName: ss.getName(), spreadsheetId: ss.getId(),
        payload: { cardLogs: readRowsAsObjects(ss, 'FO_Card_Logs'), meta: metaRows.length > 0 ? metaRows[0] : null }
      });
    }
    if (action === 'delete_card_log') {
      return jsonOut({ ok: true, app: 'FO_CARD', deleted: deleteRowById(ss, 'FO_Card_Logs', String(payload.id || '')) });
    }
    return jsonOut({ ok: false, error: 'Action tidak dikenal: ' + action });
  } catch (err) {
    return jsonOut({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

function mapCardLogRow(item) {
  return [
    safeStr(item.id), safeStr(item.dateWita), safeStr(item.shift),
    safeNum(item.guestCount), safeNum(item.foDeskCount), safeNum(item.fomSpareCount),
    safeNum(item.totalCounted), safeNum(item.baselineTotal), safeNum(item.lostCount),
    safeStr(item.notes), safeStr(item.actorName), safeStr(item.actorDepartment),
    safeStr(item.submittedAt), JSON.stringify(item)
  ];
}

function mapDailyRow(item) {
  return [
    safeStr(item.dateWita), safeStr(item.label), safeNum(item.shiftsRecorded),
    safeNum(item.guestCount), safeNum(item.foDeskCount), safeNum(item.fomSpareCount),
    safeNum(item.totalCounted), safeNum(item.baselineTotal), safeNum(item.lostCount),
    safeStr(item.latestShift), JSON.stringify(item)
  ];
}

function mapMetaRow(item) {
  return [
    safeStr(item.id || 'fo-card-meta'), safeStr(item.updatedAt || new Date().toISOString()),
    safeNum(item.totalBaselineCards), safeNum(item.totalLogs), safeNum(item.latestLostCount),
    JSON.stringify(item)
  ];
}

function ensureAllSheets(ss) {
  Object.keys(SHEET_SCHEMAS).forEach(function (name) { ensureSheetWithHeader(ss, name, SHEET_SCHEMAS[name]); });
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
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).clearContent();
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
    else { sheet.appendRow(row); idToRow[id] = sheet.getLastRow(); }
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
    if (String(ids[i][0] || '').trim() === target) { sheet.deleteRow(i + 2); return true; }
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
    if (rawIdx >= 0 && row[rawIdx]) { try { out.push(JSON.parse(String(row[rawIdx]))); return; } catch (e) {} }
    const id = String(row[0] || '').trim();
    if (!id) return;
    const obj = {};
    headers.forEach(function (h, i) { if (h !== '_rawJson') obj[h] = row[i]; });
    out.push(obj);
  });
  return out;
}

function safeStr(val) {
  if (val === null || val === undefined) return '';
  const s = String(val);
  return /^[=+\\-@\\t\\r]/.test(s) ? "'" + s : s;
}

function safeNum(val) {
  const n = Number(val);
  return isFinite(n) ? n : 0;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
}

/**
 * Google Apps Script khusus untuk Google Spreadsheet Work Order (WO) terpisah.
 * Mengelola sheet WorkOrders, WoHistory, dan WoMeta.
 */
export function generateWoAppsScriptCode(secretHint = ''): string {
  const cleanSecret = (secretHint || '').trim();
  const secretLiteral = cleanSecret ? sanitizeJsStringLiteral(cleanSecret) : "''";
  return `/**
 * ============================================================================
 * ASTON INN MATARAM — GOOGLE APPS SCRIPT PENYIMPANAN KHUSUS WORK ORDER (WO)
 * ============================================================================
 * Spreadsheet khusus Work Order:
 * https://docs.google.com/spreadsheets/d/18ZeoKIFfKJenqnf417tV98LrPuqK26-ExGxnd_u6I0U/edit?usp=sharing
 * Web App Deployment URL aktif:
 * https://script.google.com/macros/s/AKfycbxekphNvMDIy4ak1tJX_cmdwOubD9RIbbniC1ebt1QZ-D4wssZIvxzOG4zqDTNVQDUF/exec
 *
 * Cara Pasang (1 Google Spreadsheet khusus Work Order):
 * 1. Buat Google Spreadsheet baru (mis. "DB Aston Work Order").
 * 2. Klik menu Extensions -> Apps Script.
 * 3. Hapus semua kode bawaan di Code.gs, lalu tempel seluruh script ini dan simpan.
 * 4. Jika Anda memakai Secret Key di menu IT -> Database -> Work Order,
 *    samakan nilai konstanta SCRIPT_SECRET di bawah (kosongkan jika tanpa secret).
 * 5. Klik Deploy -> New deployment -> Type: Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL Web App (/exec) lalu tempel ke menu IT -> Database -> Work Order.
 */

const SCRIPT_SECRET = ${secretLiteral};

const SHEET_SCHEMAS = {
  WorkOrders: [
    'id', 'createdAt', 'updatedAt', 'department', 'roomNumber',
    'title', 'category', 'priority', 'status', 'detail',
    'statusNote', 'createdByName', 'updatedByName', 'doneAt', '_rawJson'
  ],
  WoHistory: [
    'id', 'timestamp', 'category', 'action', 'summary',
    'actorName', 'actorDepartment', 'relatedId', '_rawJson'
  ],
  WoMeta: [
    'id', 'updatedAt', 'totalWorkOrders', 'openCount', 'inProgressCount',
    'doneCount', 'totalHistory', '_rawJson'
  ]
};

function doGet() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonOut({
      ok: true,
      app: 'WO',
      spreadsheetName: ss.getName(),
      message: 'Aston Inn Mataram Work Order Spreadsheet Web App aktif.'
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
      return jsonOut({ ok: false, error: 'Secret key Spreadsheet Work Order tidak cocok.' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    ensureAllSheets(ss);

    const action = String(req.action || 'ping').trim();
    const payload = req.payload || {};

    if (action === 'ping') {
      return jsonOut({
        ok: true,
        app: 'WO',
        spreadsheetName: ss.getName(),
        spreadsheetId: ss.getId()
      });
    }

    if (action === 'sync_all') {
      const workOrders = Array.isArray(payload.workOrders) ? payload.workOrders : [];
      const history = Array.isArray(payload.history) ? payload.history : [];
      const woCount = replaceAllRows(ss, 'WorkOrders', workOrders, mapWorkOrderRow);
      const historyCount = replaceAllRows(ss, 'WoHistory', history, mapHistoryRow);
      const metaCount = payload.meta
        ? upsertRowsById(ss, 'WoMeta', [payload.meta], mapMetaRow)
        : 0;
      return jsonOut({
        ok: true,
        app: 'WO',
        spreadsheetName: ss.getName(),
        syncedCounts: {
          WorkOrders: woCount,
          WoHistory: historyCount,
          WoMeta: metaCount
        }
      });
    }

    if (action === 'delete_work_order') {
      const targetId = String(payload.id || '').trim();
      const deleted = targetId ? deleteRowById(ss, 'WorkOrders', targetId) : false;
      return jsonOut({
        ok: true,
        app: 'WO',
        spreadsheetName: ss.getName(),
        deleted: deleted
      });
    }

    if (action === 'fetch_all' || action === 'pull_all') {
      const metaList = readRowsAsObjects(ss, 'WoMeta');
      return jsonOut({
        ok: true,
        app: 'WO',
        spreadsheetName: ss.getName(),
        payload: {
          workOrders: readRowsAsObjects(ss, 'WorkOrders'),
          history: readRowsAsObjects(ss, 'WoHistory'),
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

function mapWorkOrderRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.createdAt),
    safeStr(item.updatedAt),
    safeStr(item.department),
    safeStr(item.roomNumber),
    safeStr(item.title),
    safeStr(item.category),
    safeStr(item.priority),
    safeStr(item.status),
    safeStr(item.detail),
    safeStr(item.statusNote),
    safeStr(item.createdByName),
    safeStr(item.updatedByName),
    safeStr(item.doneAt),
    JSON.stringify(item)
  ];
}

function mapHistoryRow(item) {
  return [
    safeStr(item.id),
    safeStr(item.timestamp),
    safeStr(item.category),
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
    safeStr(meta.id || 'wo-meta'),
    safeStr(meta.updatedAt || new Date().toISOString()),
    safeNum(meta.totalWorkOrders),
    safeNum(meta.openCount),
    safeNum(meta.inProgressCount),
    safeNum(meta.doneCount),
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
  return /^[=+\\-@\\t\\r]/.test(s) ? "'" + s : s;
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
`;
}

/**
 * Google Apps Script khusus untuk Google Spreadsheet Sales Call terpisah.
 * Mengelola sheet SalesCalls, SalesMeta, dan folder foto Google Drive.
 */
export function generateSalesAppsScriptCode(secretHint = ''): string {
  const cleanSecret = (secretHint || '').trim();
  const secretLiteral = cleanSecret ? sanitizeJsStringLiteral(cleanSecret) : "''";
  return `/**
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

const SCRIPT_SECRET = ${secretLiteral};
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
  const cleanBase64 = String(photoBase64).replace(/^data:[^;]+;base64,/, '').replace(/\\s+/g, '');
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
  return /^[=+\\-@\\t\\r]/.test(s) ? "'" + s : s;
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
`;
}






