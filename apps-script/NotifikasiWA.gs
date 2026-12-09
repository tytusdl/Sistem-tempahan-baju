/**
 * Modul Antrean Notifikasi WhatsApp (Fonnte API) untuk Sistem Tempahan Baju Divine Mercy.
 * (TytusPROsheet Fasa 4 — Non-Blocking Queue + Batch Trigger 1 Minit)
 *
 * Prinsip Keselamatan & Prestasi:
 * - Token Fonnte TIDAK PERNAH ditulis dalam kod atau dihantar ke frontend.
 * - Simpan rahsia dalam Project Settings -> Script Properties:
 *   1. SPREADSHEET_ID   : ID Google Sheet projek
 *   2. FONNTE_TOKEN     : Token API daripada akaun Fonnte (https://fonnte.com)
 *   3. WA_WEBHOOK_TOKEN : Kata laluan rawak (boleh sama dengan SYNC_SECRET_TOKEN)
 * - Operasi tulis/kemas kini menggunakan setValues() secara pukal.
 * - Jalankan fungsi pasangTriggerNotifikasiWA() SEKALI untuk mengaktifkan pemicu 1 minit.
 */

var WA_QUEUE_SHEET = 'AntrianNotif';
var WA_QUEUE_HEADERS = [
  'AntrianID', 'Tarikh', 'NoWA', 'Nama', 'Mesej',
  'Peristiwa', 'IDTempahan', 'Status', 'Percobaan', 'Respon', 'DihantarPada'
];

function waJsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Menormalkan nombor telefon Malaysia kepada format antarabangsa tanpa '+' (601xxxxxxxx).
 */
function waNormalizeMalaysiaPhone_(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.indexOf('00') === 0) digits = digits.slice(2);
  if (digits.indexOf('0') === 0) digits = '60' + digits.slice(1);
  if (digits.length < 9 || digits.length > 15) return '';
  return digits;
}

function waEnsureQueueSheet_(ss) {
  var sheet = ss.getSheetByName(WA_QUEUE_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(WA_QUEUE_SHEET);
    sheet.getRange(1, 1, 1, WA_QUEUE_HEADERS.length).setValues([WA_QUEUE_HEADERS]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Menerima permintaan POST `action: 'queueWa'` dari Panel Admin Firebase
 * dan memasukkan mesej ke dalam tab AntrianNotif tanpa menyekat UI.
 */
function waHandlePost_(body) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return waJsonOut_({ ok: false, error: 'Pelayan notifikasi sibuk. Cuba sebentar lagi.' });
  }
  try {
    var props = PropertiesService.getScriptProperties();
    var expectedToken = (props.getProperty('WA_WEBHOOK_TOKEN') || props.getProperty('SYNC_SECRET_TOKEN') || '').trim();
    if (!expectedToken || String(body.token || '').trim() !== expectedToken) {
      throw new Error('Token webhook WhatsApp tidak sah.');
    }
    var spreadsheetId = (props.getProperty('SPREADSHEET_ID') || '').trim();
    if (!spreadsheetId) throw new Error('SPREADSHEET_ID belum ditetapkan.');

    var phone = waNormalizeMalaysiaPhone_(body.phone);
    if (!phone) throw new Error('Nombor telefon WhatsApp tidak sah.');
    var message = String(body.message || '').trim();
    if (!message || message.length > 1500) throw new Error('Teks mesej WhatsApp tidak sah.');

    var ss = SpreadsheetApp.openById(spreadsheetId);
    var sheet = waEnsureQueueSheet_(ss);
    var nowStr = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');
    var antrianId = 'WA-' + Utilities.getUuid().slice(0, 8).toUpperCase();

    var row = [
      antrianId,
      nowStr,
      "'" + phone,
      String(body.name || '').trim().slice(0, 120),
      message,
      String(body.eventType || 'STATUS_TEMPAHAN').slice(0, 50),
      String(body.orderId || '').slice(0, 40),
      'Antri',
      0,
      '',
      ''
    ];
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, WA_QUEUE_HEADERS.length).setValues([row]);
    props.setProperty('WA_ANTRIAN_ADA', '1');

    return waJsonOut_({
      ok: true,
      antrianId: antrianId,
      phone: phone,
      message: 'Mesej dimasukkan ke antrean WhatsApp dan akan dihantar automatik dalam 1 minit.'
    });
  } catch (err) {
    return waJsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Pemicu (Time-driven trigger) setiap 1 minit untuk memproses antrean mesej Fonnte secara pukal.
 */
function prosesAntrianNotif() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('WA_ANTRIAN_ADA') !== '1') return;

  var token = (props.getProperty('FONNTE_TOKEN') || '').trim();
  var spreadsheetId = (props.getProperty('SPREADSHEET_ID') || '').trim();
  if (!token || !spreadsheetId) return;

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(8000)) return;
  try {
    var ss = SpreadsheetApp.openById(spreadsheetId);
    var sheet = ss.getSheetByName(WA_QUEUE_SHEET);
    if (!sheet || sheet.getLastRow() < 2) {
      props.setProperty('WA_ANTRIAN_ADA', '0');
      return;
    }

    var lastRow = sheet.getLastRow();
    var data = sheet.getRange(2, 1, lastRow - 1, WA_QUEUE_HEADERS.length).getValues();
    var MAX_PER_RUN = 15;
    var processed = 0;
    var hasRemaining = false;
    var changed = false;

    for (var i = 0; i < data.length; i++) {
      var status = String(data[i][7] || '');
      var tries = Number(data[i][8] || 0);
      if (status !== 'Antri' && !(status === 'Gagal' && tries < 3)) continue;

      if (processed >= MAX_PER_RUN) {
        hasRemaining = true;
        break;
      }

      var target = waNormalizeMalaysiaPhone_(data[i][2]);
      var msg = String(data[i][4] || '');
      processed++;
      changed = true;
      data[i][8] = tries + 1;

      if (!target || !msg) {
        data[i][7] = 'Batal';
        data[i][9] = 'Nombor atau mesej kosong';
        continue;
      }

      try {
        var res = UrlFetchApp.fetch('https://api.fonnte.com/send', {
          method: 'post',
          headers: { Authorization: token },
          payload: { target: target, message: msg, countryCode: '60' },
          muteHttpExceptions: true
        });
        var code = res.getResponseCode();
        var text = res.getContentText().slice(0, 200);
        var ok = false;
        try { ok = Boolean(JSON.parse(text).status); } catch (e) { ok = code >= 200 && code < 300; }

        if (ok) {
          data[i][7] = 'Terkirim';
          data[i][9] = text;
          data[i][10] = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');
        } else {
          data[i][7] = 'Gagal';
          data[i][9] = 'HTTP ' + code + ': ' + text;
          if (data[i][8] < 3) hasRemaining = true;
        }
      } catch (err) {
        data[i][7] = 'Gagal';
        data[i][9] = String(err && err.message ? err.message : err).slice(0, 200);
        if (data[i][8] < 3) hasRemaining = true;
      }

      // Jeda 2 saat antara mesej untuk mengurangkan risiko sekatan WhatsApp
      Utilities.sleep(2000);
    }

    if (changed) {
      sheet.getRange(2, 1, data.length, WA_QUEUE_HEADERS.length).setValues(data);
    }
    props.setProperty('WA_ANTRIAN_ADA', hasRemaining ? '1' : '0');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Jalankan fungsi ini SEKALI di editor Apps Script untuk memasang pemicu 1 minit.
 */
function pasangTriggerNotifikasiWA() {
  var triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'prosesAntrianNotif') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('prosesAntrianNotif').timeBased().everyMinutes(1).create();
  Logger.log('Pemicu prosesAntrianNotif (setiap 1 minit) berjaya dipasang.');
}
