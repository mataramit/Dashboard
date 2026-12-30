/**
 * Aston Inn Mataram Dashboard — Email Approval Sender (Google Apps Script)
 *
 * Cara Pasang (1x saja, GRATIS):
 * 1. Buka https://script.google.com → New Project → beri nama "Aston Email Approval"
 * 2. Hapus semua kode bawaan, lalu tempel seluruh isi file ini.
 * 3. (Opsional tapi disarankan) Ubah APPROVAL_SECRET di bawah agar sama dengan
 *    Secret Token yang diisi di menu IT → Database → Email Approval.
 *    Kosongkan '' jika tidak ingin memakai secret tambahan.
 * 4. Klik Deploy → New deployment → pilih jenis "Web app":
 *    - Execute as: Me (akun Gmail/Workspace hotel)
 *    - Who has access: Anyone
 * 5. Klik Deploy → izinkan akses Gmail/MailApp → salin URL "/exec"
 * 6. Tempel URL "/exec" tersebut di menu IT → Database → Email Approval,
 *    aktifkan toggle, simpan, lalu klik "Kirim Email Tes".
 *
 * Deployed Web App:
 * https://script.google.com/macros/s/AKfycby0heSdjcmyFh0fGpGWWeJGo71F2A1ZEEdDP1-0IU9_dT4FfRTOjJ-fnqZNWKeDtUFhIw/exec
 * Spreadsheet:
 * https://docs.google.com/spreadsheets/d/1_-uTfRNMceh7q6jvBxLj2uXiaUwvgtNRyju1Avsvk-8/edit?usp=sharing
 */

var APPROVAL_SECRET = '';
var SENDER_NAME = 'Aston Inn Mataram Dashboard';

function doGet(e) {
  return ContentService.createTextOutput(
    JSON.stringify({
      ok: true,
      service: 'aston-approval-email',
      quotaRemaining: MailApp.getRemainingDailyQuota(),
      timestamp: new Date().toISOString(),
    })
  ).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);

    if (APPROVAL_SECRET && String(payload.secret || '') !== APPROVAL_SECRET) {
      return jsonOut({ ok: false, error: 'Secret token tidak cocok.' });
    }

    var action = String(payload.action || 'sendApprovalEmail');
    if (action === 'ping') {
      return jsonOut({
        ok: true,
        quotaRemaining: MailApp.getRemainingDailyQuota(),
      });
    }

    var toList = Array.isArray(payload.to)
      ? payload.to
      : typeof payload.to === 'string' && payload.to.trim()
        ? [payload.to.trim()]
        : [];

    var cleanRecipients = [];
    for (var i = 0; i < toList.length; i++) {
      var addr = String(toList[i] || '').trim();
      if (addr && addr.indexOf('@') > 0 && cleanRecipients.indexOf(addr) === -1) {
        cleanRecipients.push(addr);
      }
    }

    if (cleanRecipients.length === 0) {
      return jsonOut({ ok: false, error: 'Tidak ada alamat email penerima yang valid.' });
    }

    var subject = String(payload.subject || 'Notifikasi Approval — Aston Inn Mataram');
    var htmlBody = String(payload.htmlBody || '');
    var textBody = String(payload.textBody || 'Silakan buka email ini dalam tampilan HTML.');

    for (var j = 0; j < cleanRecipients.length; j++) {
      MailApp.sendEmail({
        to: cleanRecipients[j],
        subject: subject,
        body: textBody,
        htmlBody: htmlBody || textBody,
        name: SENDER_NAME,
      });
    }

    return jsonOut({
      ok: true,
      sentCount: cleanRecipients.length,
      quotaRemaining: MailApp.getRemainingDailyQuota(),
    });
  } catch (err) {
    return jsonOut({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
