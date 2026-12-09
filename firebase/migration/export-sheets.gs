/**
 * Skrip Eksport Data Google Sheets & Properties ke JSON untuk Migrasi ke Firebase.
 *
 * PENTING:
 * - Skrip ini HANYA MEMBACA data. Tiada baris Google Sheets atau fail resit
 *   Google Drive akan diubah atau dipadam.
 *
 * Cara guna:
 * 1. Buka projek Apps Script sedia ada (Extensions > Apps Script daripada Google Sheet).
 * 2. Klik "+" di sebelah Files > pilih Script > namakan "ExportFirebase".
 * 3. Tampal keseluruhan kod ini dan klik Save (Ctrl + S).
 * 4. Pilih fungsi "exportAllToFirebaseJson" di bar atas dan klik Run.
 * 5. Semak Execution log untuk pautan fail JSON di Google Drive, muat turun fail itu,
 *    dan jalankan skrip import-to-firestore.mjs.
 */

function exportAllToFirebaseJson() {
  var props = PropertiesService.getScriptProperties();
  var spreadsheetId = props.getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('SPREADSHEET_ID belum ditetapkan dalam Script Properties.');

  var spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  var settings = campaignSettings_();
  var tabs = campaignTabs_(spreadsheet, settings);
  var campaignId = settings.campaignId || '';

  // 1. Baca tab Tempahan + nota sel (resit Drive, kaedah bayaran, rujukan, nota PIC)
  var ordersSheet = spreadsheet.getSheetByName(tabs.orders);
  var itemsSheet = spreadsheet.getSheetByName(tabs.items);
  var auditSheet = spreadsheet.getSheetByName(tabs.audit);

  var itemsById = {};
  if (itemsSheet && itemsSheet.getLastRow() > 1) {
    var itemRows = itemsSheet.getRange(2, 1, itemsSheet.getLastRow() - 1, 5).getValues();
    itemRows.forEach(function (row) {
      var id = String(row[0] || '').trim();
      var type = String(row[1] || '').trim();
      var size = String(row[2] || '').trim();
      var qty = Number(row[3] || 0);
      var unitRm = Number(row[4] || 0);
      if (!id || !qty) return;
      if (!itemsById[id]) itemsById[id] = [];
      var unitCents = Math.round(unitRm * 100);
      itemsById[id].push({
        type: type,
        collarType: type.indexOf('Polo') >= 0 ? 'POLO' : 'ROUND',
        sleeveType: type.indexOf('Lengan Panjang') >= 0 ? 'LONG' : 'SHORT',
        size: size,
        quantity: qty,
        unitPrice: unitCents,
        subtotal: unitCents * qty
      });
    });
  }

  var orders = [];
  var highestSerial = 0;
  if (ordersSheet && ordersSheet.getLastRow() > 1) {
    var orderCount = ordersSheet.getLastRow() - 1;
    var values = ordersSheet.getRange(2, 1, orderCount, ORDER_COLUMNS.length).getDisplayValues();
    var notes = ordersSheet.getRange(2, 1, orderCount, 1).getNotes();

    values.forEach(function (row, idx) {
      var id = String(row[0] || '').trim();
      if (!id) return;
      var meta = orderNoteMetadata_(notes[idx][0] || '');
      var items = itemsById[id] || [];
      var totalPieces = items.reduce(function (s, it) { return s + it.quantity; }, 0);
      var totalRm = Number(String(row[7] || '0').replace(/[^0-9.]/g, '')) || 0;
      var totalAmountCents = Math.round(totalRm * 100);

      // Hanya padankan nombor siri berjujukan (maks 7 digit) supaya ID heksadesimal lama tidak tersilap dibaca
      var serialMatch = /^DM2-(\d{1,7})$/.exec(id);
      if (serialMatch) {
        highestSerial = Math.max(highestSerial, Number(serialMatch[1]));
      }

      orders.push({
        id: id,
        orderRef: orderReference_(id),
        campaignId: campaignId,
        date: row[1] || '',
        timestamp: row[1] || '',
        name: row[2] || '',
        fullName: row[2] || '',
        phone: row[3] || '',
        zone: row[4] || '',
        parish: row[5] || '',
        church: row[6] || '',
        total: (totalAmountCents / 100).toFixed(2),
        totalAmountCents: totalAmountCents,
        totalPieces: totalPieces || 1,
        status: row[8] || 'Baharu',
        paymentMethod: meta.method || '',
        paymentReference: meta.reference || '',
        receiptUrl: meta.receiptUrl || '',
        receiptStoragePath: '',
        receiptMimeType: '',
        picNote: meta.picNote || '',
        items: items,
        migratedFromSheets: true
      });
    });
  }

  // 2. Baca tab Audit Trail (jika ada)
  var auditLogs = [];
  if (auditSheet && auditSheet.getLastRow() > 1) {
    var auditCount = auditSheet.getLastRow() - 1;
    var auditRows = auditSheet.getRange(2, 1, auditCount, AUDIT_COLUMNS.length).getDisplayValues();
    var auditNotes = auditSheet.getRange(2, AUDIT_COLUMNS.length, auditCount, 1).getNotes();
    auditRows.forEach(function (row, idx) {
      var eventId = String(row[0] || '').trim();
      if (!eventId) return;
      auditLogs.push({
        eventId: eventId,
        campaignId: campaignId,
        time: row[1] || '',
        orderId: row[2] || '',
        previous: row[3] || '',
        next: row[4] || '',
        action: row[5] || '',
        actor: row[6] || '',
        undoId: row[7] || '',
        detail: auditNotes[idx][0] || ''
      });
    });
  }

  // 3. Tetapan bayaran, pembekal & pentadbir (PIN hash dikekalkan, tiada teks biasa)
  var payment = readPaymentSettings_(props);
  var supplier = supplierDetails_(campaignId);
  var directory = adminDirectory_(props);
  var primaryEmail = (props.getProperty('PRIMARY_ADMIN_EMAIL') || '').trim().toLowerCase();

  var admins = [];
  if (primaryEmail) {
    admins.push({
      email: primaryEmail,
      username: primaryAdminUsername_(props),
      name: directory.profile.name || 'Titus',
      role: directory.profile.role || 'Admin Utama',
      phone: directory.profile.phone || '',
      active: true,
      isPrimary: true,
      pinSalt: props.getProperty('PRIMARY_ADMIN_PIN_SALT') || '',
      pinHash: props.getProperty('PRIMARY_ADMIN_PIN_HASH') || '',
      temporary: false
    });
  }
  adminRoster_(props, directory).forEach(function (staff) {
    if (!staff.email || staff.email === primaryEmail) return;
    admins.push({
      email: staff.email.toLowerCase(),
      username: staff.username || '',
      name: staff.name || staff.email,
      role: staff.role || 'Pentadbir',
      active: Boolean(staff.active),
      isPrimary: false,
      date: staff.date || '',
      pinSalt: staff.salt || '',
      pinHash: staff.hash || '',
      temporary: Boolean(staff.temporary),
      sessionEpoch: staff.sessionEpoch || ''
    });
  });

  var adminSecurity = {
    sharedPinSalt: props.getProperty('SHARED_ADMIN_PIN_SALT') || '',
    sharedPinHash: props.getProperty('SHARED_ADMIN_PIN_HASH') || '',
    masterPinSalt: props.getProperty('ADMIN_MANAGEMENT_PIN_SALT') || '',
    masterPinHash: props.getProperty('ADMIN_MANAGEMENT_PIN_HASH') || '',
    directoryRevision: directory.revision || ''
  };

  // 4. Baca fail gambar mockup sebenar menggunakan Drive REST API v3 (serasi skop drive.file)
  var mockupImages = {};
  if (settings && settings.mockupFiles && typeof settings.mockupFiles === 'object') {
    var oauthToken = ScriptApp.getOAuthToken();
    Object.keys(settings.mockupFiles).forEach(function (slot) {
      var fileId = settings.mockupFiles[slot];
      if (!fileId || !/^[\w-]+$/.test(String(fileId))) return;
      try {
        var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', {
          headers: { Authorization: 'Bearer ' + oauthToken },
          muteHttpExceptions: true
        });
        if (res.getResponseCode() !== 200) {
          throw new Error('HTTP ' + res.getResponseCode());
        }
        var blob = res.getBlob();
        var mime = blob.getContentType() || 'image/png';
        mockupImages[slot] = {
          fileId: String(fileId),
          mimeType: mime,
          base64: Utilities.base64Encode(blob.getBytes())
        };
      } catch (err) {
        Logger.log('Amaran: gagal membaca mockup ' + slot + ' (' + fileId + '): ' + err.message);
      }
    });
  }

  var payload = {
    exportedAt: Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', "yyyy-MM-dd'T'HH:mm:ss+08:00"),
    sourceSpreadsheetUrl: spreadsheet.getUrl(),
    sourceReceiptsFolderId: props.getProperty('RECEIPTS_FOLDER_ID') || '',
    campaignId: campaignId,
    suggestedLastNumber: Math.max(highestSerial, orders.length),
    campaignSettings: settings,
    mockupImages: mockupImages,
    paymentSettings: payment,
    supplierDetails: supplier,
    admins: admins,
    adminSecurity: adminSecurity,
    orders: orders,
    auditLogs: auditLogs
  };

  var stamp = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyyMMdd-HHmmss');
  var fileName = 'migrasi-tempahan-baju-' + stamp + '.json';
  var jsonBlob = Utilities.newBlob(JSON.stringify(payload, null, 2), 'application/json', fileName);
  var parentId = props.getProperty('PROJECT_DRIVE_FOLDER_ID') || '';
  var fileMeta = { name: fileName, mimeType: 'application/json' };
  if (parentId) fileMeta.parents = [parentId];
  var created = Drive.Files.create(fileMeta, jsonBlob, { fields: 'id,webViewLink' });
  var fileUrl = created.webViewLink || ('https://drive.google.com/file/d/' + created.id + '/view');

  Logger.log('Eksport berjaya!');
  Logger.log('Jumlah tempahan: ' + orders.length);
  Logger.log('Jumlah log audit: ' + auditLogs.length);
  Logger.log('Jumlah mockup dieksport: ' + Object.keys(mockupImages).length);
  Logger.log('Nombor pembilang dicadangkan (lastNumber): ' + payload.suggestedLastNumber);
  Logger.log('Fail Google Drive: ' + fileUrl);
  return fileUrl;
}
