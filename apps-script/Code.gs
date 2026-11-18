const OUTSIDE_ZONE = 'LUAR PAROKI KOTA BELUD';
const ORDER_COLUMNS = [
  'ID Tempahan', 'Tarikh', 'Nama Pembeli', 'Nombor Telefon', 'Zon',
  'Nama Paroki Asal', 'Nama Gereja / Chapel', 'Jumlah Bayaran (RM)', 'Status'
];
const ITEM_COLUMNS = ['ID Tempahan', 'Jenis Baju', 'Saiz', 'Kuantiti', 'Harga Seunit (RM)'];

function doGet(event) {
  const isAdmin = event?.parameter?.page === 'admin';
  if (isAdmin && !isAdmin_()) {
    return HtmlService.createHtmlOutput('<h1>Akses panel admin ditolak</h1>')
      .setTitle('Akses ditolak');
  }
  return HtmlService.createHtmlOutputFromFile(isAdmin ? 'Admin' : 'Borang')
    .setTitle(isAdmin ? 'Panel Admin Tempahan' : 'Sistem Tempahan Baju Divine Mercy')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function saveOrder(input) {
  const order = validateOrder_(input);
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('Google Sheets belum dikonfigurasi.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    const orders = getOrderSheet_(spreadsheet, 'Tempahan', ORDER_COLUMNS);
    const items = getOrderSheet_(spreadsheet, 'Item Tempahan', ITEM_COLUMNS);

    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(order));
    const id = 'DM2-' + digest.slice(0, 12).map(byte =>
      (byte & 255).toString(16).padStart(2, '0')
    ).join('').toUpperCase();

    const previous = orders.getRange('A:A').createTextFinder(id).matchEntireCell(true).findNext();
    const timestamp = previous
      ? orders.getRange(previous.getRow(), 2).getDisplayValue()
      : Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');

    const totalPieces = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const totalAmountCents = order.items.reduce((sum, item) => sum + item.subtotal, 0);

    if (!previous) {
      const orderRow = [id, timestamp, order.fullName, order.phone, order.zone,
        order.parish, order.church, totalAmountCents / 100, 'Baharu'];
      const itemRows = order.items.map(item => [
        id, item.type, item.size, item.quantity, item.unitPrice / 100
      ]);
      Sheets.Spreadsheets.batchUpdate({ requests: [
        appendRows_(orders.getSheetId(), [orderRow]),
        appendRows_(items.getSheetId(), itemRows)
      ] }, spreadsheetId);
    }

    return {
      orderId: id, timestamp, fullName: order.fullName, phone: order.phone,
      parishZone: [order.zone, order.parish, order.church].filter(Boolean).join(' · '),
      totalPieces, totalAmountCents, items: order.items
    };
  } finally {
    lock.releaseLock();
  }
}

function getOrderSheet_(spreadsheet, name, columns) {
  const sheet = spreadsheet.getSheetByName(name);
  if (!sheet || sheet.getRange(1, 1, 1, columns.length).getDisplayValues()[0]
    .some((header, index) => header !== columns[index])) {
    throw new Error('Semak susunan lajur tab ' + name + '.');
  }
  return sheet;
}

function appendRows_(sheetId, rows) {
  return {
    appendCells: {
      sheetId,
      rows: rows.map(row => ({
        values: row.map(value => ({
          userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value }
        }))
      })),
      fields: 'userEnteredValue'
    }
  };
}

function validateOrder_(input) {
  if (!input || typeof input.requestToken !== 'string' ||
      !/^[a-f0-9-]{36}$/i.test(input.requestToken)) {
    throw new Error('Sesi borang tidak sah. Muat semula halaman.');
  }

  const fullName = requiredText_(input.fullName, 'nama pembeli', 150);
  const phone = requiredText_(input.phone, 'nombor telefon', 25);
  if (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
    throw new Error('Sila semak nombor telefon.');
  }

  const zone = input.zone;
  const zones = ['ZON PEKAN', 'ZON TAMBULION', 'ZON TIMBANG', 'ZON KELAWAT',
    'ZON PURAK OGIS', 'ZON BANGKAHAK', OUTSIDE_ZONE];
  if (!zones.includes(zone)) throw new Error('Sila pilih zon tempahan.');

  const parish = zone === OUTSIDE_ZONE ? requiredText_(input.parish, 'nama paroki asal', 150) : '';
  const church = requiredText_(input.church, 'nama gereja atau chapel', 150);
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 64) {
    throw new Error('Sila semak item dalam troli.');
  }
  return { requestToken: input.requestToken, fullName, phone, zone, parish, church,
    items: input.items.map(validateItem_) };
}

function requiredText_(value, label, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > maxLength) throw new Error('Sila semak ' + label + '.');
  return text;
}

function validateItem_(item) {
  if (!item) throw new Error('Item tempahan tidak sah.');
  const { category, collarType, sleeveType, size, quantity } = item;
  const sizes = {
    ADULT: ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL'],
    KIDS: ['24', '26', '28', '30', '32']
  };
  if (!['ADULT', 'KIDS'].includes(category) || !sizes[category].includes(size) ||
      !['ROUND', 'POLO'].includes(collarType) || !['SHORT', 'LONG'].includes(sleeveType) ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
    throw new Error('Varian atau kuantiti baju tidak sah.');
  }

  const unitPrice = 3000 + (collarType === 'POLO' ? 500 : 0) +
    (sleeveType === 'LONG' ? 500 : 0) + (['5XL', '6XL', '7XL', '8XL'].includes(size) ? 500 : 0);
  const type = [
    category === 'ADULT' ? 'Dewasa' : 'Kanak-kanak',
    collarType === 'POLO' ? 'Polo' : 'Round Neck',
    sleeveType === 'LONG' ? 'Lengan Panjang' : 'Lengan Pendek'
  ].join(' · ');

  return { type, collarType, sleeveType, size, quantity, unitPrice, subtotal: unitPrice * quantity };
}


const ADMIN_STATUSES = ['Baharu', 'Pending', 'Disahkan', 'Ditolak'];

function isAdmin_() {
  const email = Session.getActiveUser().getEmail().trim().toLowerCase();
  const configured = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '';
  return Boolean(email) && configured.split(',').some(value => value.trim().toLowerCase() === email);
}

function openAdminOrders_() {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Google Sheets belum dikonfigurasi.');
  return getOrderSheet_(SpreadsheetApp.openById(id), 'Tempahan', ORDER_COLUMNS);
}

function listAdminOrders() {
  const sheet = openAdminOrders_();
  const count = sheet.getLastRow() - 1;
  if (count < 1) return { orders: [], statuses: ADMIN_STATUSES };
  const orders = sheet.getRange(2, 1, count, ORDER_COLUMNS.length).getDisplayValues()
    .filter(row => row[0])
    .reverse()
    .map(([id, date, name, phone, zone, parish, church, total, status]) =>
      ({ id, date, name, phone, zone, parish, church, total, status }));
  return { orders, statuses: ADMIN_STATUSES };
}

function updateAdminOrderStatus(id, expectedStatus, nextStatus) {
  const sheet = openAdminOrders_();
  if (typeof id !== 'string' || !id.trim() || id.length > 100 ||
      typeof expectedStatus !== 'string' || !ADMIN_STATUSES.includes(nextStatus)) {
    throw new Error('Tempahan atau status tidak sah.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const count = sheet.getLastRow() - 1;
    const match = count > 0 && sheet.getRange(2, 1, count, 1).createTextFinder(id)
      .matchEntireCell(true).matchCase(true).findNext();
    if (!match) throw new Error('Tempahan tidak ditemui.');

    const cell = sheet.getRange(match.getRow(), ORDER_COLUMNS.length);
    const current = cell.getDisplayValue();
    if (current === nextStatus) return current;
    if (current !== expectedStatus) {
      throw new Error('Status sudah berubah. Muat semula senarai dan cuba lagi.');
    }
    cell.setValue(nextStatus);
    SpreadsheetApp.flush();
    return nextStatus;
  } finally {
    lock.releaseLock();
  }
}
