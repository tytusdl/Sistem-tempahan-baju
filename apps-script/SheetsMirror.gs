/**
 * Modul Cerminan & Penyegerakan Firebase -> Google Sheets (TytusPROsheet Fasa 6).
 *
 * Cara pemasangan:
 * 1. Buka Google Sheet projek -> Extensions -> Apps Script.
 * 2. Klik "+" -> Script -> namakan "SheetsMirror".
 * 3. Tampal kod ini dan klik Save.
 * 4. Di Project Settings -> Script Properties, tetapkan:
 *    - SPREADSHEET_ID    : ID Google Sheet sasaran
 *    - SYNC_SECRET_TOKEN : Kata laluan rawak (contoh: jana 24 aksara rawak; JANGAN letak dalam kod!)
 * 5. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 6. Salin URL `/exec` dan masukkan ke Panel Admin Firebase -> Tetapan Cerminan Google Sheets.
 *
 * Prinsip Prestasi & Keselamatan:
 * - Tidak menyentuh tab asal (menulis ke tab "Mirror · Tempahan", "Mirror · Item Tempahan",
 *   dan "Mirror · Ringkasan Zon").
 * - Semua penulisan menggunakan operasi pukal (batch setValues), sifar gelung setValue.
 */

var MIRROR_ORDER_HEADERS = [
  'ID Tempahan', 'Saluran', 'Tarikh', 'Nama Pembeli', 'Nombor Telefon', 'Zon',
  'Paroki Asal', 'Gereja / Chapel', 'Pilihan Pengambilan', 'Kurier',
  'Alamat Penghantaran', 'Nota Penghantaran', 'Jumlah Helai', 'Jumlah Bayaran (RM)',
  'Status', 'Kaedah Bayaran', 'Rujukan Bayaran', 'Nota PIC', 'Pautan / Laluan Resit'
];

var MIRROR_ITEM_HEADERS = [
  'ID Tempahan', 'Nama Pembeli', 'Zon', 'Status', 'Jenis Baju', 'Saiz', 'Kuantiti', 'Harga Seunit (RM)', 'Subtotal (RM)'
];

var MIRROR_ZONE_HEADERS = [
  'Zon', 'Bil. Pesanan', 'Jumlah Helai', 'Disahkan', 'Menunggu', 'Ditolak', 'Jumlah Disahkan (RM)'
];

function mirrorJsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function mirrorVerifyToken_(props, token) {
  var expected = (props.getProperty('SYNC_SECRET_TOKEN') || '').trim();
  if (!expected) {
    throw new Error('SYNC_SECRET_TOKEN belum ditetapkan dalam Script Properties.');
  }
  if (String(token || '').trim() !== expected) {
    throw new Error('Token penyegerakan tidak sah.');
  }
}

function mirrorEnsureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.setFrozenRows(1);
  return sheet;
}

/**
 * Ujian sambungan pantas (?ping=1) untuk mengesahkan Web App aktif.
 */
function mirrorHandleGet_(e) {
  var params = (e && e.parameter) || {};
  if (params.ping) {
    var props = PropertiesService.getScriptProperties();
    return mirrorJsonOut_({
      ok: true,
      service: 'SheetsMirror + NotifikasiWA',
      configured: Boolean(props.getProperty('SPREADSHEET_ID') && props.getProperty('SYNC_SECRET_TOKEN')),
      fonnteConfigured: Boolean(props.getProperty('FONNTE_TOKEN')),
      time: Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss')
    });
  }
  return mirrorJsonOut_({ ok: true, message: 'Endpoint Cerminan Google Sheets aktif. Gunakan ?ping=1 atau POST JSON.' });
}

/**
 * Menerima kumpulan rekod tempahan dari Firebase dan menulis secara pukal (batch) ke Google Sheets.
 */
function mirrorHandlePost_(e) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return mirrorJsonOut_({ ok: false, error: 'Pelayan sedang sibuk menyegerak. Cuba sebentar lagi.' });
  }
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    var props = PropertiesService.getScriptProperties();
    mirrorVerifyToken_(props, body.token);

    if (body.action === 'ping') {
      return mirrorJsonOut_({ ok: true, message: 'Token sah dan sambungan Google Sheets sedia.' });
    }
    if (body.action !== 'syncOrders') {
      throw new Error('Tindakan tidak dikenali: ' + body.action);
    }

    var spreadsheetId = (props.getProperty('SPREADSHEET_ID') || '').trim();
    if (!spreadsheetId) throw new Error('SPREADSHEET_ID belum ditetapkan dalam Script Properties.');

    var ss = SpreadsheetApp.openById(spreadsheetId);
    var orders = Array.isArray(body.orders) ? body.orders : [];

    var orderRows = [];
    var itemRows = [];
    var zoneMap = {};

    orders.forEach(function (o) {
      var items = Array.isArray(o.items) ? o.items : [];
      var pieces = items.reduce(function (sum, it) { return sum + (Number(it.quantity) || 0); }, 0);
      var totalNum = Number(o.total || 0) || (Number(o.totalAmountCents || 0) / 100);
      var status = String(o.status || 'Baharu');
      var zone = String(o.zone || 'TIADA ZON');

      orderRows.push([
        o.orderRef || o.id || '',
        o.orderChannel === 'FIZIKAL' ? 'Fizikal' : 'Online',
        o.date || '',
        o.name || '',
        "'" + String(o.phone || ''),
        zone,
        o.parish || '',
        o.church || '',
        o.deliveryMethod || '',
        o.courier || '',
        o.shippingAddress || '',
        o.shippingNote || '',
        pieces,
        Number(totalNum.toFixed(2)),
        status,
        o.paymentMethod === 'CASH' ? 'Tunai' : (o.paymentMethod === 'TRANSFER' ? 'Pindahan Bank' : ''),
        o.paymentReference || '',
        o.picNote || '',
        o.receiptUrl || o.receiptStoragePath || ''
      ]);

      items.forEach(function (it) {
        var qty = Number(it.quantity || 0);
        var unitRm = Number(it.unitPrice || 0) / 100;
        var subRm = Number(it.subtotal || 0) / 100;
        itemRows.push([
          o.orderRef || o.id || '',
          o.name || '',
          zone,
          status,
          it.type || '',
          String(it.size || ''),
          qty,
          Number(unitRm.toFixed(2)),
          Number(subRm.toFixed(2))
        ]);
      });

      if (!zoneMap[zone]) {
        zoneMap[zone] = { count: 0, pieces: 0, confirmed: 0, pending: 0, rejected: 0, total: 0 };
      }
      zoneMap[zone].count++;
      zoneMap[zone].pieces += pieces;
      if (status === 'Disahkan') {
        zoneMap[zone].confirmed++;
        zoneMap[zone].total += totalNum;
      } else if (status === 'Ditolak') {
        zoneMap[zone].rejected++;
      } else {
        zoneMap[zone].pending++;
      }
    });

    var zoneRows = Object.keys(zoneMap).sort().map(function (z) {
      var g = zoneMap[z];
      return [z, g.count, g.pieces, g.confirmed, g.pending, g.rejected, Number(g.total.toFixed(2))];
    });

    var shOrders = mirrorEnsureSheet_(ss, 'Mirror · Tempahan', MIRROR_ORDER_HEADERS);
    if (orderRows.length) {
      shOrders.getRange(2, 1, orderRows.length, MIRROR_ORDER_HEADERS.length).setValues(orderRows);
    }

    var shItems = mirrorEnsureSheet_(ss, 'Mirror · Item Tempahan', MIRROR_ITEM_HEADERS);
    if (itemRows.length) {
      shItems.getRange(2, 1, itemRows.length, MIRROR_ITEM_HEADERS.length).setValues(itemRows);
    }

    var shZones = mirrorEnsureSheet_(ss, 'Mirror · Ringkasan Zon', MIRROR_ZONE_HEADERS);
    if (zoneRows.length) {
      shZones.getRange(2, 1, zoneRows.length, MIRROR_ZONE_HEADERS.length).setValues(zoneRows);
    }

    // Rekod cap masa penyegerakan terakhir dalam sel nota tajuk
    shOrders.getRange('A1').setNote(
      'Disegerak dari Firebase pada ' + (body.syncedAt || '') +
      ' oleh ' + (body.syncedBy || '') +
      ' (' + orders.length + ' tempahan)'
    );

    return mirrorJsonOut_({
      ok: true,
      syncedOrders: orderRows.length,
      syncedItems: itemRows.length,
      syncedZones: zoneRows.length,
      sheetUrl: ss.getUrl()
    });
  } catch (err) {
    return mirrorJsonOut_({ ok: false, error: err && err.message ? err.message : String(err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * Titik masuk Web App jika dipasang sebagai projek GAS berasingan (disyorkan).
 * Jika digabung bersama Code.gs dalam projek yang sama, padamkan fungsi doGet(e) ini
 * supaya tidak bertindih dengan doGet(event) milik Code.gs.
 */
function doGet(e) {
  return mirrorHandleGet_(e);
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var parsed = JSON.parse(raw);
    if (parsed && parsed.action === 'queueWa' && typeof waHandlePost_ === 'function') {
      return waHandlePost_(parsed);
    }
  } catch (ignore) {
    // Biarkan mirrorHandlePost_ menguruskan ralat JSON
  }
  return mirrorHandlePost_(e);
}
