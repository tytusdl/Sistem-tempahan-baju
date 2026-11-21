const PAYMENT_QR_CROP_DIGEST = 'WMIIpF0yB6taE4/f/PPgXrt5Oi2kbOdjz9MsBJaQoQo=';
const OUTSIDE_ZONE = 'LUAR PAROKI KOTA BELUD';
const ORDER_COLUMNS = [
  'ID Tempahan', 'Tarikh', 'Nama Pembeli', 'Nombor Telefon', 'Zon',
  'Nama Paroki Asal', 'Nama Gereja / Chapel', 'Jumlah Bayaran (RM)', 'Status'
];
const PARISH_ZONES_DATA = {
  'ZON PEKAN': ['St Edmund Kota Belud', 'St Cecelia Piasau', 'St Anastasia Ratau', 'St Flora Lasau Tintapon'],
  'ZON TAMBULION': ['St Dominic Tambulion', 'St William Tempasuk 1', 'St Augustine Tempasuk 2'],
  'ZON TIMBANG': ['St Joseph Mantanau', 'St Alphonsus Ulu Kukut', 'St Hilary Timbang', 'Salib Suci Dudar'],
  'ZON KELAWAT': ['St Thomas Kelawat', 'St Raphael Pompod', 'St John Vianney', 'St Anthony Pituru', 'St Francis Assisi'],
  'ZON PURAK OGIS': ['St William Purak Ogis', 'St Nancy Melangkap', 'St Cathrine Kebayau', 'St Martin Sogoh'],
  'ZON BANGKAHAK': ['Santa Maria Ratu Bangkahak', 'St John of the Cross Gonok', 'St Theresa Kalibungan', 'St Francis Xavier Sumsum']
};
const ITEM_COLUMNS = ['ID Tempahan', 'Jenis Baju', 'Saiz', 'Kuantiti', 'Harga Seunit (RM)'];

function doGet(event) {
  const params = event?.parameter || {};
  if (params.state?.startsWith('admin-google-')) return finishAdminGoogleSignIn_(params);
  const isAdmin = params.page === 'admin';
  if (isAdmin && !adminEmail_()) return adminGoogleSignInPage_();
  if (isAdmin && !isAdmin_()) {
    const email = adminEmail_();
    const pin = adminPinProfile_(PropertiesService.getScriptProperties(), email);
    return adminPinPage_(Boolean(pin?.temporary && hasAdminPinSession_(email, pin)), Boolean(verifiedAdminGoogleEmail_()));
  }
  return HtmlService.createHtmlOutputFromFile(isAdmin ? 'Admin' : 'Borang')
    .setTitle(isAdmin ? 'Panel Admin Tempahan' : 'Sistem Tempahan Baju')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function orderReference_(id) {
  const match = /^DM2-([0-9a-f]{8})[0-9a-f]+$/i.exec(id);
  return match ? 'DM2-' + match[1].toUpperCase() : id;
}

function auditReference_(id) {
  const match = /^([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.exec(id);
  return match ? 'A-' + match[1].toUpperCase() : id;
}

function saveOrder(input, receipt) {
  const order = validateOrder_(input);
  if (order.payment?.method === 'CASH' && receipt) throw new Error('Sila pilih pindahan untuk melampirkan resit.');
  const attachment = validateReceipt_(receipt);
  if (order.payment?.method === 'TRANSFER' && !attachment) {
    throw new Error('Sila muat naik bukti pembayaran untuk pindahan bank.');
  }
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!spreadsheetId) throw new Error('Google Sheets belum dikonfigurasi.');

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    const settings = campaignSettings_();
    const campaignId = settings.campaignId || '';
    if ((input?.campaignId || '') !== campaignId) throw new Error('Kempen sudah bertukar. Muat semula borang sebelum menghantar tempahan.');
    const tabs = campaignTabs_(spreadsheet, settings);
    const orders = getOrderSheet_(spreadsheet, tabs.orders, ORDER_COLUMNS);
    const items = getOrderSheet_(spreadsheet, tabs.items, ITEM_COLUMNS);

    const identity = campaignId ? [campaignId, order, attachment?.hash || ''] : attachment ? [order, attachment.hash] : order;
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(identity));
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
      if (order.zone !== OUTSIDE_ZONE && (!Object.prototype.hasOwnProperty.call(settings.zoneChurches, order.zone) ||
          !settings.zoneChurches[order.zone].includes(order.church))) {
        throw new Error('Sila pilih gereja atau chapel yang sepadan dengan zon anda.');
      }
      if (!campaignAvailability_(settings).acceptOrders) throw new Error('Tempahan sedang ditutup.');
      if (order.items.some(item => !campaignVariantAllowed_(item, settings.variants))) {
        throw new Error('Pilihan baju sudah berubah.');
      }
      if (order.items.some(item => item.unitPrice !== priceForItem_(
        item.type.startsWith('Dewasa') ? 'ADULT' : 'KIDS', item.collarType, item.sleeveType, item.size, settings.prices
      ))) {
        throw new Error('Harga tempahan sudah berubah.');
      }
      const orderRow = [id, timestamp, order.fullName, order.phone, order.zone,
        order.parish, order.church, totalAmountCents / 100, 'Baharu'];
      const itemRows = order.items.map(item => [
        id, item.type, item.size, item.quantity, item.unitPrice / 100
      ]);
      const orderWrite = appendRows_(orders.getSheetId(), [orderRow]);
      const receiptUrl = attachment ? saveReceipt_(id, attachment) : '';
      if (order.payment || receiptUrl) {
        orderWrite.appendCells.rows[0].values[0].note = order.payment
          ? JSON.stringify({ ...order.payment, receiptUrl }) : receiptUrl;
        orderWrite.appendCells.fields += ',note';
      }
      Sheets.Spreadsheets.batchUpdate({ requests: [
        orderWrite,
        appendRows_(items.getSheetId(), itemRows)
      ] }, spreadsheetId);
    }

    return {
      orderId: id, orderRef: orderReference_(id), timestamp, fullName: order.fullName, phone: order.phone,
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

  const zone = requiredText_(input.zone, 'zon tempahan', 80);

  const parish = zone === OUTSIDE_ZONE ? requiredText_(input.parish, 'nama paroki asal', 150) : '';
  const church = requiredText_(input.church, 'nama gereja atau chapel', 150);
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 64) {
    throw new Error('Sila semak item dalam troli.');
  }
  const order = { requestToken: input.requestToken, fullName, phone, zone, parish, church,
    items: input.items.map(validateItem_) };
  if (input.paymentMethod !== undefined) {
    const method = input.paymentMethod;
    if (!['CASH', 'TRANSFER'].includes(method)) throw new Error('Sila pilih kaedah pembayaran.');
    const reference = method === 'TRANSFER' && typeof input.paymentReference === 'string'
      ? input.paymentReference.trim() : '';
    if (reference.length > 100) throw new Error('Sila hadkan nombor rujukan kepada 100 aksara.');
    order.payment = { method, reference };
  }
  return order;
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

  const unitPrice = item.quotedUnitPrice ?? priceForItem_(category, collarType, sleeveType, size, PRICE_DEFAULTS);
  if (!Number.isSafeInteger(unitPrice) || unitPrice < 0 || unitPrice > 400000) {
    throw new Error('Harga item tempahan tidak sah.');
  }
  const type = [
    category === 'ADULT' ? 'Dewasa' : 'Kanak-kanak',
    collarType === 'POLO' ? 'Polo' : 'Round Neck',
    sleeveType === 'LONG' ? 'Lengan Panjang' : 'Lengan Pendek'
  ].join(' · ');

  return { type, collarType, sleeveType, size, quantity, unitPrice, subtotal: unitPrice * quantity };
}


const ADMIN_STATUSES = ['Baharu', 'Pending', 'Disahkan', 'Ditolak'];

function adminDirectory_(props) {
  const saved = JSON.parse(props.getProperty('ADMIN_DIRECTORY') || '{}');
  return { staff: [], profile: {}, revision: '', ...saved };
}

function legacyAdminEmails_(props) {
  return [...new Set((props.getProperty('ADMIN_EMAILS') || '').split(',')
    .map(email => email.trim().toLowerCase()).filter(Boolean))];
}

function adminEmail_() {
  const props = PropertiesService.getScriptProperties();
  const email = Session.getActiveUser().getEmail().trim().toLowerCase();
  if (email && isRegisteredAdminEmail_(props, email)) return email;
  const verified = verifiedAdminGoogleEmail_();
  return verified && isRegisteredAdminEmail_(props, verified) ? verified : '';
}

function isRegisteredAdminEmail_(props, email) {
  if (email === props.getProperty('PRIMARY_ADMIN_EMAIL')) return true;
  const record = adminDirectory_(props).staff.find(staff => staff.email === email);
  return record ? record.active : legacyAdminEmails_(props).includes(email);
}

function adminGoogleConfig_() {
  const props = PropertiesService.getScriptProperties();
  const clientId = props.getProperty('ADMIN_GOOGLE_CLIENT_ID');
  const clientSecret = props.getProperty('ADMIN_GOOGLE_CLIENT_SECRET');
  const redirectUri = props.getProperty('ADMIN_GOOGLE_REDIRECT_URI') || ScriptApp.getService().getUrl();
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

function adminGoogleIdentityKey_() {
  const browser = Session.getTemporaryActiveUserKey();
  return browser ? 'admin-google-identity:' + browser : '';
}

function verifiedAdminGoogleEmail_() {
  if (!PropertiesService.getScriptProperties().getProperty('ADMIN_GOOGLE_CLIENT_ID')) return '';
  const key = adminGoogleIdentityKey_();
  return key ? CacheService.getScriptCache().get(key) || '' : '';
}

function adminGoogleSignInPage_(notice = '') {
  const config = adminGoogleConfig_();
  const identityKey = adminGoogleIdentityKey_();
  if (!config || !identityKey) {
    return HtmlService.createHtmlOutput('<h1>Akses panel admin ditolak</h1>').setTitle('Akses ditolak');
  }
  const state = 'admin-google-' + Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(state, identityKey, 600);
  const query = Object.entries({
    client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code',
    scope: 'openid email', state, prompt: 'select_account'
  }).map(([key, value]) => key + '=' + encodeURIComponent(value)).join('&amp;');
  return HtmlService.createHtmlOutput(
    '<!doctype html><html lang="ms"><head><base target="_top"><style>' +
    'body{background:#faf7f2;color:#251d1c;font:16px system-ui;padding:16px}main{max-width:360px;margin:10vh auto;background:white;padding:24px;border:1px solid #e6ded4;border-radius:16px}h1{color:#6b1a24;margin-top:0}a{display:inline-block;background:#6b1a24;color:white;border-radius:8px;padding:10px 14px;text-decoration:none}' +
    '</style></head><body><main><h1>Log Masuk Admin</h1><p>' +
    (notice || 'Pilih akaun Google berdaftar, kemudian sahkan PIN Panel Admin.') +
    '</p><a href="https://accounts.google.com/o/oauth2/v2/auth?' + query + '">Teruskan dengan Google</a></main></body></html>'
  ).setTitle('Log Masuk Admin').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function finishAdminGoogleSignIn_(params) {
  const config = adminGoogleConfig_();
  const identityKey = adminGoogleIdentityKey_();
  const state = params.state;
  const code = params.code;
  const invalid = 'Pengesahan Google gagal atau tamat. Sila cuba lagi.';
  if (!config || !identityKey || !/^admin-google-[0-9a-f-]{72}$/i.test(state) ||
      typeof code !== 'string' || !code || code.length > 2048) return adminGoogleSignInPage_(invalid);
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (cache.get(state) !== identityKey) return adminGoogleSignInPage_(invalid);
    cache.remove(state);
  } finally {
    lock.releaseLock();
  }
  try {
    const exchange = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
      method: 'post',
      payload: { code, client_id: config.clientId, client_secret: config.clientSecret,
        redirect_uri: config.redirectUri, grant_type: 'authorization_code' },
      muteHttpExceptions: true
    });
    if (exchange.getResponseCode() !== 200) return adminGoogleSignInPage_(invalid);
    const token = JSON.parse(exchange.getContentText()).access_token;
    if (!token) return adminGoogleSignInPage_(invalid);
    const account = UrlFetchApp.fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true
    });
    if (account.getResponseCode() !== 200) return adminGoogleSignInPage_(invalid);
    const profile = JSON.parse(account.getContentText());
    const email = String(profile.email || '').trim().toLowerCase();
    const domain = email.split('@')[1];
    const authoritative = domain === 'gmail.com' || (Boolean(domain) && profile.hd === domain);
    const props = PropertiesService.getScriptProperties();
    if (!authoritative || profile.email_verified !== true || !isRegisteredAdminEmail_(props, email)) {
      return adminGoogleSignInPage_('Akaun Google ini belum didaftarkan sebagai pentadbir aktif.');
    }
    const active = adminEmail_();
    const keys = active ? [adminPinSessionKey_(active), adminManagementSessionKey_(active)] : [];
    keys.push(adminPinSessionKey_(email), adminManagementSessionKey_(email));
    cache.removeAll(keys);
    cache.put(identityKey, email, 3600);
    return adminPinPage_(false, true);
  } catch (_) {
    return adminGoogleSignInPage_(invalid);
  }
}

function primaryAdminUsername_(props) {
  return (props.getProperty('PRIMARY_ADMIN_USERNAME') || 'Titus').trim();
}

function adminPinProfile_(props, email) {
  if (email === props.getProperty('PRIMARY_ADMIN_EMAIL')) {
    return { username: primaryAdminUsername_(props), salt: props.getProperty('PRIMARY_ADMIN_PIN_SALT'),
      hash: props.getProperty('PRIMARY_ADMIN_PIN_HASH'), attemptsKey: 'PRIMARY_ADMIN_PIN_ATTEMPTS' };
  }
  const staff = adminDirectory_(props).staff.find(record => record.email === email);
  const shared = sharedAdminPin_(props);
  const credentials = staff?.hash ? staff : shared && { ...shared, ...staff, username: staff?.username || email };
  return credentials ? { ...credentials, attemptsKey: 'STAFF_PIN_ATTEMPTS_' + pinDigest_(email) } : null;
}

function sharedAdminPin_(props) {
  const salt = props.getProperty('SHARED_ADMIN_PIN_SALT');
  const hash = props.getProperty('SHARED_ADMIN_PIN_HASH');
  return salt && hash ? { salt, hash } : null;
}

function isAdmin_() {
  const email = adminEmail_();
  if (!email) return false;
  const profile = adminPinProfile_(PropertiesService.getScriptProperties(), email);
  return !profile || (!profile.temporary && hasAdminPinSession_(email, profile));
}

function adminPinSessionKey_(email) {
  return 'admin-pin:' + Session.getTemporaryActiveUserKey() + ':' + pinDigest_(email);
}

function hasAdminPinSession_(email, profile) {
  return Boolean(profile?.hash) && CacheService.getScriptCache().get(adminPinSessionKey_(email)) === adminPinSessionValue_(profile);
}

function adminPinSessionValue_(profile) {
  return profile.hash + ':' + (profile.sessionEpoch || '');
}

function getAdminPanelUrl(action) {
  if (action === 'logout') return logoutAdmin_();
  if (!adminEmail_()) return '';
  const url = ScriptApp.getService().getUrl();
  return url ? url + '?page=admin' : '';
}

function getAdminLoginEntry(identifier) {
  if (identifier !== undefined) {
    const email = adminEmail_();
    const profile = email && adminPinProfile_(PropertiesService.getScriptProperties(), email);
    return { valid: Boolean(profile && adminIdentifierMatches_(identifier, email, profile)) };
  }
  const url = getAdminPanelUrl();
  if (!url) {
    const config = adminGoogleConfig_();
    return config ? { url: config.redirectUri + '?page=admin', pinRequired: false } : null;
  }
  const email = adminEmail_();
  const props = PropertiesService.getScriptProperties();
  return { url, pinRequired: Boolean(adminPinProfile_(props, email)),
    helpEmail: props.getProperty('PRIMARY_ADMIN_EMAIL') || email };
}

function pinDigest_(value) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value));
}

function newAdminPin_(pin) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('Masukkan PIN empat digit.');
  const salt = Utilities.getUuid();
  return { salt, hash: pinDigest_(salt + pin) };
}

function verifyAdminPin_(props, profile, pin) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('Masukkan PIN empat digit.');
  if (!profile?.salt || !profile.hash) throw new Error('PIN admin belum dikonfigurasi.');
  const now = Date.now();
  const attempts = JSON.parse(props.getProperty(profile.attemptsKey) || '{}');
  const count = attempts.until > now ? attempts.count : 0;
  if (count >= 5) throw new Error('Terlalu banyak percubaan. Cuba lagi selepas tempoh sekatan.');
  if (pinDigest_(profile.salt + pin) !== profile.hash) {
    props.setProperty(profile.attemptsKey, JSON.stringify({
      count: count + 1, until: attempts.until > now ? attempts.until : now + 15 * 60 * 1000
    }));
    throw new Error('PIN tidak sepadan.');
  }
  props.deleteProperty(profile.attemptsKey);
}

function logoutAdmin_() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const email = adminEmail_();
    const keys = email ? [adminPinSessionKey_(email), adminManagementSessionKey_(email)] : [];
    const identityKey = adminGoogleIdentityKey_();
    if (identityKey) keys.push(identityKey);
    if (keys.length) CacheService.getScriptCache().removeAll(keys);
    return ScriptApp.getService().getUrl();
  } finally {
    lock.releaseLock();
  }
}

function adminIdentifierMatches_(identifier, email, profile) {
  const name = typeof identifier === 'string' ? identifier.trim().toLowerCase().replace(/^@/, '') : '';
  return Boolean(name && (name === email || name === profile.username.toLowerCase()));
}

function unlockAdminPinFromPopup(identifier, pin) {
  return unlockAdminPin(pin, identifier);
}

function unlockAdminPin(pin, identifier) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const email = adminEmail_();
    const props = PropertiesService.getScriptProperties();
    const profile = email && adminPinProfile_(props, email);
    if (!profile) throw new Error('Akses panel admin ditolak.');
    if (identifier !== undefined && !adminIdentifierMatches_(identifier, email, profile)) {
      throw new Error('E-mel atau nama pengguna tidak sepadan dengan akaun Google ini.');
    }
    verifyAdminPin_(props, profile, pin);
    CacheService.getScriptCache().put(adminPinSessionKey_(email), adminPinSessionValue_(profile), 3600);
    return getAdminPanelUrl();
  } finally {
    lock.releaseLock();
  }
}

function changeTemporaryAdminPin(pin) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const email = adminEmail_();
    const props = PropertiesService.getScriptProperties();
    const directory = adminDirectory_(props);
    const staff = directory.staff.find(record => record.email === email);
    if (!staff?.temporary || !hasAdminPinSession_(email, staff)) throw new Error('Sahkan PIN sementara dahulu.');
    const credentials = newAdminPin_(pin);
    if (pinDigest_(staff.salt + pin) === staff.hash) throw new Error('Pilih PIN yang berbeza daripada PIN sementara.');
    Object.assign(staff, credentials, { temporary: false });
    directory.revision = Utilities.getUuid();
    props.setProperty('ADMIN_DIRECTORY', serializeAdminDirectory_(directory));
    CacheService.getScriptCache().put(adminPinSessionKey_(email), adminPinSessionValue_(staff), 3600);
    return getAdminPanelUrl();
  } finally {
    lock.releaseLock();
  }
}

function adminPinPage_(changePin, requireIdentifier = false) {
  return HtmlService.createHtmlOutput(`<!doctype html>
<html lang="ms"><head><base target="_top"><style>
body{margin:0;background:#faf7f2;color:#282020;font:16px system-ui,sans-serif;padding:24px}
main{max-width:350px;margin:8vh auto;background:white;border:1px solid #ded3c7;border-radius:16px;padding:24px}
h1{margin:0 0 18px;color:#6b1a24} input,button,a{font:inherit}
input{display:block;box-sizing:border-box;width:100%;padding:10px;margin:6px 0 12px;border:1px solid #ac9b91;border-radius:6px}
button,a{display:inline-block;background:#6b1a24;color:white;border:0;border-radius:6px;padding:10px 14px;text-decoration:none}
[hidden]{display:none!important}
</style></head><body><main><h1>Panel Admin</h1>
<form id="pinForm">
${requireIdentifier && !changePin ? '<label for="identifier">E-mel / Nama Pengguna</label><input id="identifier" autocomplete="username" required>' : ''}
<label for="pin">${changePin ? 'Tetapkan PIN baharu empat digit' : 'PIN empat digit'}</label>
<input id="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required>
<button type="submit">${changePin ? 'Simpan PIN Baharu' : 'Sahkan PIN'}</button>
</form><p id="message" role="status"></p><a id="open" hidden>Buka Panel Admin</a>
<script>
const form = document.getElementById('pinForm');
const pin = document.getElementById('pin');
const button = form.querySelector('button');
const message = document.getElementById('message');
form.addEventListener('submit', event => {
  event.preventDefault();
  button.disabled = true;
  message.textContent = 'Mengesahkan PIN…';
  const runner = google.script.run.withSuccessHandler(url => {
    pin.value = '';
    form.hidden = true;
    message.textContent = 'PIN disahkan.';
    const link = document.getElementById('open');
    link.href = url;
    link.hidden = false;
    link.focus();
  }).withFailureHandler(error => {
    pin.value = '';
    message.textContent = error.message || 'PIN gagal disahkan.';
    button.disabled = false;
    pin.focus();
  });
  if (${changePin}) runner.changeTemporaryAdminPin(pin.value);
  else if (document.getElementById('identifier')) runner.unlockAdminPinFromPopup(document.getElementById('identifier').value, pin.value);
  else runner.unlockAdminPin(pin.value);
});
</script></main></body></html>`).setTitle('PIN Panel Admin')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function openAdminSpreadsheet_() {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Google Sheets belum dikonfigurasi.');
  return SpreadsheetApp.openById(id);
}

function listAdminOrders() {
  const spreadsheet = openAdminSpreadsheet_();
  const settings = campaignSettings_();
  const tabs = campaignTabs_(spreadsheet, settings);
  const sheet = getOrderSheet_(spreadsheet, tabs.orders, ORDER_COLUMNS);
  const itemSheet = getOrderSheet_(spreadsheet, tabs.items, ITEM_COLUMNS);
  const count = sheet.getLastRow() - 1;
  const sheetUrl = spreadsheet.getUrl() + '#gid=' + sheet.getSheetId();
  const folderId = PropertiesService.getScriptProperties().getProperty('RECEIPTS_FOLDER_ID') || '';
  const receiptFolderUrl = /^[\w-]+$/.test(folderId) ? 'https://drive.google.com/drive/folders/' + folderId : '';
  const branding = Object.fromEntries(['title', 'brandName', 'brandTag', 'brandSubtitle', 'footerOrganization']
    .map(key => [key, settings[key]]));
  if (count < 1) return { orders: [], statuses: ADMIN_STATUSES, sheetUrl, receiptFolderUrl, branding };
  const itemsById = new Map();
  const itemCount = itemSheet.getLastRow() - 1;
  const items = itemCount > 0 ? itemSheet.getRange(2, 1, itemCount, 4).getDisplayValues() : [];
  for (const [id, type, size, quantity] of items) {
    if (!id || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1) continue;
    if (!itemsById.has(id)) itemsById.set(id, []);
    itemsById.get(id).push({ type, size, quantity: Number(quantity) });
  }
  const notes = sheet.getRange(2, 1, count, 1).getNotes();
  const orders = sheet.getRange(2, 1, count, ORDER_COLUMNS.length).getDisplayValues()
    .map(([id, date, name, phone, zone, parish, church, total, status], index) => {
      const payment = orderNoteMetadata_(notes[index][0]);
      const receiptUrl = payment.receiptUrl || '';
      return { id, orderRef: orderReference_(id), date, name, phone, zone, parish, church, total, status, receiptUrl,
        paymentMethod: payment.method || '', paymentReference: payment.reference || '', picNote: payment.picNote || '', items: itemsById.get(id) || [] };
    })
    .filter(order => order.id)
    .reverse();
  return { orders, statuses: ADMIN_STATUSES, sheetUrl, receiptFolderUrl, branding };
}

function getAdminOrderReceipt(id) {
  const spreadsheet = openAdminSpreadsheet_();
  if (typeof id !== 'string' || !id || id.length > 100) throw new Error('ID tempahan tidak sah.');
  const sheet = getOrderSheet_(spreadsheet, campaignTabs_(spreadsheet).orders, ORDER_COLUMNS);
  const count = sheet.getLastRow() - 1;
  const cell = count > 0 && sheet.getRange(2, 1, count, 1).createTextFinder(id)
    .matchEntireCell(true).matchCase(true).findNext();
  if (!cell) throw new Error('Tempahan tidak ditemui.');
  const receiptUrl = orderNoteMetadata_(cell.getNote()).receiptUrl || '';
  const fileId = receiptUrl.match(/^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/view$/)?.[1];
  const folder = PropertiesService.getScriptProperties().getProperty('RECEIPTS_FOLDER_ID');
  if (!fileId || !folder) throw new Error('Resit tidak ditemui.');
  const file = Drive.Files.get(fileId, { fields: 'mimeType,size,parents,trashed,appProperties' });
  const format = RECEIPT_FORMATS[file.mimeType];
  if (!format || file.trashed || !file.parents?.includes(folder) ||
      (file.appProperties?.orderId && file.appProperties.orderId !== id) || Number(file.size) > RECEIPT_LIMIT) {
    throw new Error('Fail resit tidak dapat dibuka.');
  }
  const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }
  });
  const bytes = response.getBlob().getBytes();
  if (bytes.length > RECEIPT_LIMIT || !format.signature.every((byte, index) => index < bytes.length && (bytes[index] & 255) === byte)) {
    throw new Error('Fail resit tidak dapat dibuka.');
  }
  return { mimeType: file.mimeType, base64: Utilities.base64Encode(bytes), name: orderReference_(id) + '.' + format.extension };
}

function orderNoteMetadata_(note) {
  if (note.startsWith('{')) {
    try {
      const value = JSON.parse(note);
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (!/^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/view$/.test(value.receiptUrl || '')) delete value.receiptUrl;
        return value;
      }
    } catch (_) { /* Catatan lama mungkin teks biasa. */ }
  }
  if (/^https:\/\/drive\.google\.com\/file\/d\/[\w-]+\/view$/.test(note)) return { receiptUrl: note };
  return note ? { legacyNote: note } : {};
}

const AUDIT_SHEET = 'Audit Trail';
const AUDIT_COLUMNS = ['ID Perubahan', 'Tarikh', 'ID Tempahan', 'Status Asal', 'Status Baharu', 'Tindakan', 'Akaun Admin', 'ID Rujukan'];

function updateAdminOrderStatus(id, expectedStatus, nextStatus) {
  return changeOrderStatus_(id, expectedStatus, nextStatus, '');
}

function undoAdminOrderStatus(id, eventId) {
  if (typeof eventId !== 'string' || !/^[\w-]{1,100}$/.test(eventId)) {
    throw new Error('ID perubahan tidak sah.');
  }
  return changeOrderStatus_(id, null, null, eventId);
}

function listAdminAudit() {
  const spreadsheet = openAdminSpreadsheet_();
  const { audit: name } = campaignTabs_(spreadsheet);
  const audit = spreadsheet.getSheetByName(name);
  if (!audit) return [];
  getOrderSheet_(spreadsheet, name, AUDIT_COLUMNS);
  const last = audit.getLastRow();
  if (last < 2) return [];
  const start = Math.max(2, last - 99);
  const props = PropertiesService.getScriptProperties();
  const primary = (props.getProperty('PRIMARY_ADMIN_EMAIL') || '').trim().toLowerCase();
  const users = new Map(adminDirectory_(props).staff.map(staff => [staff.email, staff.username]));
  if (primary) users.set(primary, primaryAdminUsername_(props));
  const seen = new Set();
  const rows = audit.getRange(start, 1, last - start + 1, AUDIT_COLUMNS.length).getDisplayValues();
  const noteDetails = rows.some(row => row[5] === 'Nota PIC')
    ? audit.getRange(start, AUDIT_COLUMNS.length, rows.length, 1).getNotes() : [];
  return rows.map(([eventId, time, orderId, previous, next, action, actor], index) =>
    ({ eventId, time, orderId, previous, next, action, actor, detail: noteDetails[index]?.[0] || '' }))
    .reverse().filter(event => event.eventId).map(event => {
      const { orderId, action, actor } = event;
      const canUndo = !seen.has(orderId) && action === 'Kemas kini status';
      if (action === 'Kemas kini status' || action === 'Buat asal') seen.add(orderId);
      const actorName = users.get(actor.trim().toLowerCase()) || '';
      return { ...event, orderRef: orderReference_(orderId), auditRef: auditReference_(event.eventId), actorName, canUndo };
    });
}

function changeOrderStatus_(id, expected, next, undoId) {
  const spreadsheet = openAdminSpreadsheet_();
  if (typeof id !== 'string' || !id.trim() || id.length > 100 ||
      (!undoId && (typeof expected !== 'string' || !ADMIN_STATUSES.includes(next)))) {
    throw new Error('Tempahan atau status tidak sah.');
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const tabs = campaignTabs_(spreadsheet);
    const sheet = getOrderSheet_(spreadsheet, tabs.orders, ORDER_COLUMNS);
    const count = sheet.getLastRow() - 1;
    const match = count > 0 && sheet.getRange(2, 1, count, 1).createTextFinder(id)
      .matchEntireCell(true).matchCase(true).findNext();
    if (!match) throw new Error('Tempahan tidak ditemui.');

    const row = match.getRow();
    const current = sheet.getRange(row, ORDER_COLUMNS.length).getDisplayValue();
    if (!undoId && current === next) return current;
    const audit = spreadsheet.getSheetByName(tabs.audit);
    const requests = [];
    const auditId = prepareAuditSheet_(spreadsheet, tabs.audit, audit, requests);

    if (undoId) {
      const auditCount = audit ? audit.getLastRow() - 1 : 0;
      const matches = auditCount > 0
        ? audit.getRange(2, 3, auditCount, 1).createTextFinder(id).matchEntireCell(true).matchCase(true).findAll()
        : [];
      let latest = [];
      for (const rowNumber of matches.map(cell => cell.getRow()).sort((a, b) => b - a)) {
        const record = audit.getRange(rowNumber, 1, 1, AUDIT_COLUMNS.length).getDisplayValues()[0];
        if (record[5] === 'Kemas kini status' || record[5] === 'Buat asal') {
          latest = record;
          break;
        }
      }
      if (latest[0] !== undoId || latest[5] !== 'Kemas kini status' || latest[4] !== current) {
        throw new Error('Status sudah berubah. Muat semula sejarah sebelum cuba lagi.');
      }
      expected = latest[4];
      next = latest[3];
    }
    if (current !== expected) throw new Error('Status sudah berubah. Muat semula senarai dan cuba lagi.');

    const action = undoId ? 'Buat asal' : 'Kemas kini status';
    const time = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');
    requests.push({ updateCells: {
      start: { sheetId: sheet.getSheetId(), rowIndex: row - 1, columnIndex: ORDER_COLUMNS.length - 1 },
      rows: [{ values: [{ userEnteredValue: { stringValue: next } }] }],
      fields: 'userEnteredValue'
    } }, appendRows_(auditId, [[Utilities.getUuid(), time, id, current, next, action,
      adminEmail_(), undoId]]));
    Sheets.Spreadsheets.batchUpdate({ requests }, spreadsheet.getId());
    return next;
  } finally {
    lock.releaseLock();
  }
}

function prepareAuditSheet_(spreadsheet, name, audit, requests) {
  if (audit) return getOrderSheet_(spreadsheet, name, AUDIT_COLUMNS).getSheetId();
  const ids = new Set(spreadsheet.getSheets().map(tab => tab.getSheetId()));
  let id = 13003;
  while (ids.has(id)) id++;
  requests.push({ addSheet: { properties: { sheetId: id, title: name,
    gridProperties: { frozenRowCount: 1 } } } }, appendRows_(id, [AUDIT_COLUMNS]));
  return id;
}

function saveAdminOrderNote(id, expectedNote, text) {
  const spreadsheet = openAdminSpreadsheet_();
  const note = requiredText_(text, 'nota PIC', 450);
  if (typeof id !== 'string' || !id.trim() || id.length > 100 || typeof expectedNote !== 'string') {
    throw new Error('Tempahan tidak sah.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const tabs = campaignTabs_(spreadsheet);
    const sheet = getOrderSheet_(spreadsheet, tabs.orders, ORDER_COLUMNS);
    const count = sheet.getLastRow() - 1;
    const match = count > 0 && sheet.getRange(2, 1, count, 1).createTextFinder(id)
      .matchEntireCell(true).matchCase(true).findNext();
    if (!match) throw new Error('Tempahan tidak ditemui.');
    const row = match.getRow();
    const metadata = orderNoteMetadata_(sheet.getRange(row, 1, 1, 1).getNotes()[0][0]);
    if (metadata.picNote === note) return note;
    if ((metadata.picNote || '') !== expectedNote) throw new Error('Nota PIC sudah berubah. Segerak semula tempahan.');
    metadata.picNote = note;
    const requests = [];
    const auditId = prepareAuditSheet_(spreadsheet, tabs.audit, spreadsheet.getSheetByName(tabs.audit), requests);
    const time = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd HH:mm:ss');
    const log = appendRows_(auditId, [[Utilities.getUuid(), time, id, '', '', 'Nota PIC',
      adminEmail_(), '']]);
    log.appendCells.fields += ',note';
    log.appendCells.rows[0].values[AUDIT_COLUMNS.length - 1].note = note;
    requests.push({
      updateCells: {
        start: { sheetId: sheet.getSheetId(), rowIndex: row - 1, columnIndex: 0 },
        rows: [{ values: [{ note: JSON.stringify(metadata) }] }],
        fields: 'note'
      }
    }, log);
    Sheets.Spreadsheets.batchUpdate({ requests }, spreadsheet.getId());
    return note;
  } finally {
    lock.releaseLock();
  }
}

const RECEIPT_LIMIT = 5 * 1024 * 1024;
const RECEIPT_FORMATS = {
  'image/jpeg': { extension: 'jpg', signature: [255, 216, 255] },
  'image/png': { extension: 'png', signature: [137, 80, 78, 71, 13, 10, 26, 10] },
  'application/pdf': { extension: 'pdf', signature: [37, 80, 68, 70, 45] }
};

function validateReceipt_(receipt) {
  if (receipt == null) return null;
  const format = RECEIPT_FORMATS[receipt.mimeType];
  if (!format?.signature || typeof receipt.base64 !== 'string' ||
      receipt.base64.length > Math.ceil(RECEIPT_LIMIT / 3) * 4) {
    throw new Error('Sila pilih resit PDF, JPG atau PNG sehingga 5 MB.');
  }
  let bytes;
  try {
    bytes = Utilities.base64Decode(receipt.base64);
  } catch (error) {
    throw new Error('Sila pilih semula fail resit.');
  }
  if (bytes.length > RECEIPT_LIMIT ||
      !format.signature.every((byte, index) => index < bytes.length && (bytes[index] & 255) === byte)) {
    throw new Error('Sila pilih fail resit yang sah sehingga 5 MB.');
  }
  const hash = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
  );
  return { bytes, hash, mimeType: receipt.mimeType, extension: format.extension };
}

const MOCKUP_SLOTS = Object.freeze({ front: 'Hadapan', back: 'Belakang', left: 'Lengan Kiri', right: 'Lengan Kanan' });
const MOCKUP_LIMIT = 2 * 1024 * 1024;
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

function setupProjectDrive_(props) {
  let root = props.getProperty('PROJECT_DRIVE_FOLDER_ID');
  if (!root) {
    root = Drive.Files.create({ name: 'Sistem Tempahan Baju Divine Mercy', mimeType: DRIVE_FOLDER_MIME }, null, { fields: 'id' }).id;
    props.setProperty('PROJECT_DRIVE_FOLDER_ID', root);
  }
  let receipts = props.getProperty('RECEIPTS_FOLDER_ID');
  if (receipts) {
    const folder = Drive.Files.get(receipts, { fields: 'parents,mimeType,trashed' });
    if (folder.trashed || folder.mimeType !== DRIVE_FOLDER_MIME) throw new Error('Folder resit sedia ada tidak dapat digunakan.');
    const parents = folder.parents || [];
    if (!parents.includes(root)) {
      const options = { addParents: root, fields: 'id' };
      if (parents.length) options.removeParents = parents.join(',');
      Drive.Files.update({}, receipts, null, options);
    }
  } else {
    receipts = Drive.Files.create({ name: 'Resit Tempahan Baju Divine Mercy', mimeType: DRIVE_FOLDER_MIME, parents: [root] }, null, { fields: 'id' }).id;
    props.setProperty('RECEIPTS_FOLDER_ID', receipts);
  }
  let mockups = props.getProperty('MOCKUP_FOLDER_ID');
  if (!mockups) {
    mockups = Drive.Files.create({ name: 'Gambar Mockup Baju', mimeType: DRIVE_FOLDER_MIME, parents: [root] }, null, { fields: 'id' }).id;
    props.setProperty('MOCKUP_FOLDER_ID', mockups);
  }
  return { root, receipts, mockups };
}

function setupProjectDrive() {
  const props = PropertiesService.getScriptProperties();
  if (!isAdmin_() || !canEditPaymentSettings_(props)) throw new Error('Hanya admin utama boleh mengurus folder projek.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    setupProjectDrive_(props);
    flushMockupTrash_(props);
    return projectDriveLinks_(props);
  } finally {
    lock.releaseLock();
  }
}

function projectDriveLinks_(props) {
  const keys = { root: 'PROJECT_DRIVE_FOLDER_ID', receipts: 'RECEIPTS_FOLDER_ID', mockups: 'MOCKUP_FOLDER_ID' };
  return Object.fromEntries(Object.entries(keys).map(([key, property]) => {
    const id = props.getProperty(property);
    return [key, id ? 'https://drive.google.com/drive/folders/' + id : ''];
  }));
}

function validateMockupChanges_(changes) {
  if (changes === undefined) return [];
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('Suntingan gambar tidak sah.');
  return Object.entries(changes).map(([slot, image]) => {
    if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot)) throw new Error('Pandangan mockup tidak sah.');
    if (image === null) return [slot, null];
    const { mimeType, base64 } = image || {};
    const format = mimeType === 'image/png' ? ['png', 'iVBORw0KGgo'] : mimeType === 'image/jpeg' ? ['jpg', '/9j/'] : null;
    if (!format || typeof base64 !== 'string' || base64.length > Math.ceil(MOCKUP_LIMIT / 3) * 4 ||
        base64.length % 4 || !base64.startsWith(format[1]) || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new Error('Gunakan gambar JPG atau PNG sehingga 2 MB.');
    }
    const bytes = Utilities.base64Decode(base64);
    if (!bytes.length || bytes.length > MOCKUP_LIMIT) throw new Error('Gambar melebihi 2 MB.');
    return [slot, { mimeType, bytes, name: 'Mockup Baju - ' + MOCKUP_SLOTS[slot] + '.' + format[0] }];
  });
}

function trashMockup_(id) {
  try {
    Drive.Files.update({ trashed: true }, id);
    return true;
  } catch (error) {
    console.warn('Mockup gagal dipindahkan ke Sampah: ' + error.message);
    return false;
  }
}

function flushMockupTrash_(props) {
  const pending = JSON.parse(props.getProperty('MOCKUP_TRASH_QUEUE') || '[]');
  if (!pending.length) return false;
  const failed = pending.filter(id => !trashMockup_(id));
  if (failed.length) props.setProperty('MOCKUP_TRASH_QUEUE', JSON.stringify(failed));
  else props.deleteProperty('MOCKUP_TRASH_QUEUE');
  return failed.length > 0;
}

function getCampaignMockup(slot) {
  if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot)) return '';
  const settings = campaignSettings_();
  const id = settings.mockupFiles?.[slot];
  if (!id || !/^[\w-]+$/.test(id)) return '';
  if (settings['view_' + slot] !== 'on' && !isAdmin_()) return '';
  const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media', {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }
  });
  const blob = response.getBlob();
  const mimeType = blob.getContentType();
  if (mimeType !== 'image/jpeg' && mimeType !== 'image/png') return '';
  return 'data:' + mimeType + ';base64,' + Utilities.base64Encode(blob.getBytes());
}

function saveReceipt_(orderId, receipt) {
  const properties = PropertiesService.getScriptProperties();
  let folderId = properties.getProperty('RECEIPTS_FOLDER_ID');
  if (!folderId) {
    const root = properties.getProperty('PROJECT_DRIVE_FOLDER_ID');
    const folder = Drive.Files.create({
      ...(root ? { parents: [root] } : {}),
      name: 'Resit Tempahan Baju Divine Mercy',
      mimeType: 'application/vnd.google-apps.folder'
    });
    folderId = folder.id;
    properties.setProperty('RECEIPTS_FOLDER_ID', folderId);
  }

  const existing = Drive.Files.list({
    q: "'" + folderId + "' in parents and trashed = false and appProperties has { key='orderId' and value='" + orderId + "' }",
    fields: 'files(id)',
    pageSize: 1
  }).files?.[0];
  const name = orderReference_(orderId) + '.' + receipt.extension;
  const file = existing || Drive.Files.create({
    name,
    mimeType: receipt.mimeType,
    parents: [folderId],
    appProperties: { orderId }
  }, Utilities.newBlob(receipt.bytes, receipt.mimeType, name), { fields: 'id' });
  return 'https://drive.google.com/file/d/' + file.id + '/view';
}


const SUPPLIER_FIELDS = ['po', 'factory', 'due', 'contact', 'fabric', 'printing', 'instructions', 'unitCost', 'depositRate'];

function supplierProperty_(campaignId) {
  return campaignId ? 'SUPPLIER_DETAILS_' + campaignId : 'SUPPLIER_DETAILS';
}

function supplierDetails_(campaignId = campaignSettings_().campaignId) {
  const defaults = Object.fromEntries(SUPPLIER_FIELDS.map(key => [key, '']));
  const saved = PropertiesService.getScriptProperties().getProperty(supplierProperty_(campaignId));
  return { ...defaults, revision: campaignId || '', ...JSON.parse(saved || '{}') };
}

function saveSupplierDetails(input) {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  if (!input || typeof input.revision !== 'string' || !validCampaignDate_(input.due)) {
    throw new Error('Semak tarikh siap pesanan pembekal.');
  }
  const details = {};
  for (const field of SUPPLIER_FIELDS) {
    if (['unitCost', 'depositRate'].includes(field) && input[field] === undefined) continue;
    if (typeof input[field] !== 'string' || input[field].length > 450) {
      throw new Error('Setiap butiran pesanan mestilah 450 aksara atau kurang.');
    }
    details[field] = input[field].trim();
  }

  for (const [field, max] of [['unitCost', 999999], ['depositRate', 100]]) {
    const value = details[field];
    if (value && (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value) || Number(value) > max)) {
      throw new Error('Semak kos sehelai dan peratus deposit pembekal.');
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const current = supplierDetails_();
    if (current.revision !== input.revision) {
      throw new Error('Butiran sudah berubah. Muat semula ringkasan dan cuba lagi.');
    }
    if (details.unitCost === undefined) details.unitCost = current.unitCost;
    if (details.depositRate === undefined) details.depositRate = current.depositRate;
    details.revision = Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty(supplierProperty_(campaignSettings_().campaignId), JSON.stringify(details));
    return details;
  } finally {
    lock.releaseLock();
  }
}
function listSupplierSummary() {
  const spreadsheet = openAdminSpreadsheet_();
  const settings = campaignSettings_();
  const tabs = campaignTabs_(spreadsheet, settings);
  const orders = getOrderSheet_(spreadsheet, tabs.orders, ORDER_COLUMNS);
  const items = getOrderSheet_(spreadsheet, tabs.items, ITEM_COLUMNS);
  const orderCount = orders.getLastRow() - 1;
  const itemCount = items.getLastRow() - 1;
  if (orderCount < 1) return { rows: [], pieces: 0, orders: 0, details: supplierDetails_(settings.campaignId) };

  const eligible = new Set(orders.getRange(2, 1, orderCount, ORDER_COLUMNS.length).getDisplayValues()
    .filter(row => row[0] && row[8] === 'Disahkan' && !/^UJIAN\b/i.test(row[2].trim()))
    .map(row => row[0]));

  const variants = new Map();
  const included = new Set();
  let pieces = 0;
  const sizes = ['24', '26', '28', '30', '32', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL'];
  const itemRows = itemCount > 0 ? items.getRange(2, 1, itemCount, 4).getValues() : [];
  for (const [id, type, rawSize, quantity] of itemRows) {
    if (!eligible.has(id)) continue;
    const size = String(rawSize).trim();
    if (!type || !sizes.includes(size) || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new Error('Semak varian atau kuantiti bagi tempahan ' + id + ' dalam Item Tempahan.');
    }
    const key = JSON.stringify([type, size]);
    const variant = variants.get(key) || { type, size, quantity: 0 };
    variant.quantity += quantity;
    variants.set(key, variant);
    included.add(id);
    pieces += quantity;
  }
  if (included.size !== eligible.size) {
    throw new Error('Ada tempahan disahkan tanpa item. Semak tab Item Tempahan.');
  }
  const rows = [...variants.values()].sort((a, b) =>
    a.type.localeCompare(b.type) || sizes.indexOf(a.size) - sizes.indexOf(b.size));
  return { rows, pieces, orders: included.size, details: supplierDetails_(settings.campaignId) };
}


function getOrderAvailability() {
  return campaignAvailability_(campaignSettings_()).acceptOrders;
}

function setOrderAvailability(expectedOpen, open) {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  if (typeof open !== 'boolean' || typeof expectedOpen !== 'boolean') {
    throw new Error('Tetapan tempahan tidak sah.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const settings = campaignSettings_();
    const current = settings.open;
    if (current === open) return current;
    if (current !== expectedOpen) throw new Error('Tetapan sudah berubah. Muat semula dan cuba lagi.');
    const properties = PropertiesService.getScriptProperties();
    if (settings.revision) {
      properties.setProperty('CAMPAIGN_SETTINGS', JSON.stringify({ ...settings, open, revision: Utilities.getUuid() }));
    } else {
      properties.setProperty('ORDERS_CLOSED', String(!open));
    }
    return open;
  } finally {
    lock.releaseLock();
  }
}

const VARIANT_DEFAULTS = {
  categories: ['ADULT', 'KIDS'],
  collars: ['ROUND', 'POLO'],
  sleeves: ['SHORT', 'LONG'],
  adultSizes: ['S','M','L','XL','2XL','3XL','4XL','5XL','6XL','7XL','8XL'],
  kidsSizes: ['24','26','28','30','32']
};

function validateCampaignVariants_(variants) {
  const result = {};
  for (const [key, allowed] of Object.entries(VARIANT_DEFAULTS)) {
    const selected = variants?.[key];
    if (!Array.isArray(selected) || selected.length > allowed.length ||
        selected.some(value => !allowed.includes(value))) {
      throw new Error('Semak pilihan varian dan saiz.');
    }
    result[key] = allowed.filter(value => selected.includes(value));
  }
  if (!result.categories.length || !result.collars.length || !result.sleeves.length ||
      (result.categories.includes('ADULT') && !result.adultSizes.length) ||
      (result.categories.includes('KIDS') && !result.kidsSizes.length)) {
    throw new Error('Aktifkan sekurang-kurangnya satu kategori, satu kolar, satu lengan dan satu saiz bagi setiap kategori aktif.');
  }
  return result;
}

function campaignVariantAllowed_(item, variants) {
  const adult = item.type.startsWith('Dewasa');
  return variants.categories.includes(adult ? 'ADULT' : 'KIDS') &&
    variants.collars.includes(item.collarType) && variants.sleeves.includes(item.sleeveType) &&
    (adult ? variants.adultSizes : variants.kidsSizes).includes(item.size);
}

const PRICE_DEFAULTS = { adult: 3000, kids: 3000, polo: 500, longSleeve: 500, large: 500 };

function priceForItem_(category, collarType, sleeveType, size, prices) {
  return (category === 'ADULT' ? prices.adult : prices.kids) +
    (collarType === 'POLO' ? prices.polo : 0) +
    (sleeveType === 'LONG' ? prices.longSleeve : 0) +
    (category === 'ADULT' && ['5XL', '6XL', '7XL', '8XL'].includes(size) ? prices.large : 0);
}

function validateCampaignPrices_(prices) {
  if (!prices || Object.keys(PRICE_DEFAULTS).some(key =>
    !Number.isSafeInteger(prices[key]) || prices[key] < 0 || prices[key] > 100000)) {
    throw new Error('Semak harga dan surcaj. Masukkan nilai antara RM0.00 dan RM1,000.00.');
  }
  return Object.fromEntries(Object.keys(PRICE_DEFAULTS).map(key => [key, prices[key]]));
}

const CAMPAIGN_DEFAULTS = {
  prices: PRICE_DEFAULTS,
  variants: VARIANT_DEFAULTS,
  title: 'TEMPAHAN BAJU DIVINE MERCY VOL. 2',
  pickup: 'Foyer Gereja St. Edmund Kota Belud',
  start: '',
  end: '',
  closedMessage: 'Tempahan sedang ditutup.',
  contacts: [
    { name: 'Pn. Agnes Gomez', role: 'Urusetia Tempahan', phone: '+60128892110' },
    { name: 'En. Dominic Tan', role: 'Penyelaras Edaran & Belia', phone: '+60193425519' }
  ]
};

const CAMPAIGN_BRANDING = Object.freeze({
  mockup_front: {"value":"","max":500,"kind":"url"},
  view_front: {"value":"on","max":2,"kind":"toggle"},
  mockup_back: {"value":"","max":500,"kind":"url"},
  view_back: {"value":"on","max":2,"kind":"toggle"},
  mockup_left: {"value":"","max":500,"kind":"url"},
  view_left: {"value":"on","max":2,"kind":"toggle"},
  mockup_right: {"value":"","max":500,"kind":"url"},
  view_right: {"value":"on","max":2,"kind":"toggle"},
  shirtFabric: {"value":"","max":80,"kind":"text"},
  chartVisible: {"value":"on","max":2,"kind":"toggle"},
  measure_5_0: {"value":"48 cm","max":30,"kind":"measurement"},
  measure_5_1: {"value":"68 cm","max":30,"kind":"measurement"},
  measure_5_2: {"value":"41 cm","max":30,"kind":"measurement"},
  measure_6_0: {"value":"50 cm","max":30,"kind":"measurement"},
  measure_6_1: {"value":"70 cm","max":30,"kind":"measurement"},
  measure_6_2: {"value":"43 cm","max":30,"kind":"measurement"},
  measure_7_0: {"value":"53 cm","max":30,"kind":"measurement"},
  measure_7_1: {"value":"73 cm","max":30,"kind":"measurement"},
  measure_7_2: {"value":"45 cm","max":30,"kind":"measurement"},
  measure_8_0: {"value":"56 cm","max":30,"kind":"measurement"},
  measure_8_1: {"value":"75 cm","max":30,"kind":"measurement"},
  measure_8_2: {"value":"48 cm","max":30,"kind":"measurement"},
  measure_9_0: {"value":"58 - 63 cm","max":30,"kind":"measurement"},
  measure_9_1: {"value":"77 - 81 cm","max":30,"kind":"measurement"},
  measure_9_2: {"value":"50 - 54 cm","max":30,"kind":"measurement"},
  measure_10_0: {"value":"66 - 74 cm","max":30,"kind":"measurement"},
  measure_10_1: {"value":"83 - 87 cm","max":30,"kind":"measurement"},
  measure_10_2: {"value":"56 - 60 cm","max":30,"kind":"measurement"},
  measure_0_0: {"value":"33 cm","max":30,"kind":"measurement"},
  measure_0_1: {"value":"45 cm","max":30,"kind":"measurement"},
  measure_0_2: {"value":"29 cm","max":30,"kind":"measurement"},
  measure_1_0: {"value":"36 cm","max":30,"kind":"measurement"},
  measure_1_1: {"value":"49 cm","max":30,"kind":"measurement"},
  measure_1_2: {"value":"31 cm","max":30,"kind":"measurement"},
  measure_2_0: {"value":"39 cm","max":30,"kind":"measurement"},
  measure_2_1: {"value":"53 cm","max":30,"kind":"measurement"},
  measure_2_2: {"value":"33 cm","max":30,"kind":"measurement"},
  measure_3_0: {"value":"42 cm","max":30,"kind":"measurement"},
  measure_3_1: {"value":"57 cm","max":30,"kind":"measurement"},
  measure_3_2: {"value":"35 cm","max":30,"kind":"measurement"},
  measure_4_0: {"value":"44 cm","max":30,"kind":"measurement"},
  measure_4_1: {"value":"61 cm","max":30,"kind":"measurement"},
  measure_4_2: {"value":"37 cm","max":30,"kind":"measurement"},
  chartPdf: {"value":"","max":500,"kind":"url"},
  "footerOrganization": {
    "max": 120,
    "value": "Paroki Divine Mercy Kota Belud"
  },
  "footerLocation": {
    "max": 200,
    "value": "Pusat Pengurusan Pastoral & Liturgi Keuskupan Agung Kota Kinabalu, Sabah."
  },
  "footerCopyright": {
    "max": 160,
    "value": "© 2025 Paroki Divine Mercy Kota Belud. Hak Cipta Terpelihara."
  },
  "footerService": {
    "max": 200,
    "value": "Sistem Pengurusan Tempahan Vol. 2 · Dikelola oleh Jawatankuasa IT Paroki"
  },
  "brandName": {
    "max": 80,
    "value": "DIVINE MERCY"
  },
  "brandTag": {
    "max": 30,
    "value": "Vol. 2"
  },
  "brandSubtitle": {
    "max": 150,
    "value": "Sistem Tempahan Rasmi Paroki Kota Belud"
  },
  "heroTitle": {
    "max": 120,
    "value": ""
  },
  "heroBadge": {
    "max": 100,
    "value": "Edisi Rasmi Paroki Kota Belud · Siri Vol. 2"
  },
  "welcome": {
    "max": 450,
    "value": "Shalom! Sila pilih saiz & kuantiti baju Divine Mercy Vol. 2 di bawah. Pastikan nombor telefon dan zon serahan adalah tepat bagi melancarkan edaran rasmi."
  },
  cashGuideTitle: { max: 100, value: 'Panduan Pembayaran Tunai (Cash to PIC):' },
  cashGuideInstructions: { max: 500, value: 'Sila sediakan wang tunai yang secukupnya dan serahkan terus kepada PIC Urusetia Tempahan di Foyer Gereja St. Edmund Kota Belud atau mengikut penyelaras zon masing-masing.' },
  cashGuideConfirmation: { max: 250, value: 'Tempahan akan disemak oleh urus setia selepas bayaran diterima.' },
  "buyerNote": {
    "max": 250,
    "value": "Sahkan saiz & zon dengan teliti sebelum hantar. Resit bayaran diperlukan bagi pengesahan."
  }
});

function campaignSettings_() {
  const properties = PropertiesService.getScriptProperties();
  const saved = JSON.parse(properties.getProperty('CAMPAIGN_SETTINGS') || '{}');
  return {
    ...CAMPAIGN_DEFAULTS,
    ...Object.fromEntries(Object.entries(CAMPAIGN_BRANDING).map(([key, field]) => [key, field.value])),
    open: properties.getProperty('ORDERS_CLOSED') !== 'true',
    revision: '',
    ...saved,
    zoneChurches: saved.zoneChurches || PARISH_ZONES_DATA
  };
}

function campaignAvailability_(settings) {
  if (!settings.open) return { acceptOrders: false, notice: settings.closedMessage };
  const today = Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd');
  if (settings.start && today < settings.start) {
    const [year, month, day] = settings.start.split('-');
    return { acceptOrders: false, notice: 'Tempahan bermula pada ' + day + '/' + month + '/' + year + '.' };
  }
  if (settings.end && today > settings.end) return { acceptOrders: false, notice: settings.closedMessage };
  return { acceptOrders: true, notice: '' };
}

function readPaymentSettings_(props) {
  const name = (props.getProperty('PAYMENT_BANK_NAME') || '').trim();
  const holder = (props.getProperty('PAYMENT_BANK_HOLDER') || '').trim();
  const account = (props.getProperty('PAYMENT_BANK_ACCOUNT') || '').trim();
  const revision = props.getProperty('PAYMENT_SETTINGS_REVISION') || '';
  const result = { name, holder, account, revision, qrImage: '', qrCrop: false };
  const count = Number(props.getProperty('PAYMENT_QR_PARTS'));
  if (!Number.isInteger(count) || count < 1 || count > 20) return result;
  const parts = Array.from({ length: count }, (_, index) => props.getProperty('PAYMENT_QR_' + (index + 1)));
  if (parts.every(Boolean)) {
    const base64 = parts.join('');
    const mime = props.getProperty('PAYMENT_QR_MIME') === 'image/png' ? 'image/png' : 'image/jpeg';
    result.qrImage = 'data:' + mime + ';base64,' + base64;
    result.qrCrop = mime === 'image/jpeg' &&
      Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, base64)) === PAYMENT_QR_CROP_DIGEST;
  }
  return result;
}

function canEditPaymentSettings_(props) {
  const primary = props.getProperty('PRIMARY_ADMIN_EMAIL');
  return !primary || adminEmail_() === primary;
}

function getAdminPaymentSettings_() {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  const props = PropertiesService.getScriptProperties();
  return { ...readPaymentSettings_(props), editable: canEditPaymentSettings_(props) };
}

function preparePaymentSettings_(props, input) {
  if (!canEditPaymentSettings_(props)) throw new Error('Hanya admin utama boleh mengubah butiran bayaran.');
  if (!input || typeof input.revision !== 'string') throw new Error('Muat semula tetapan bayaran.');
  const name = requiredText_(input.name, 'nama bank', 100);
  const holder = requiredText_(input.holder, 'nama pemegang akaun', 150);
  const account = requiredText_(input.account, 'nombor akaun', 40);
  if (!/^[0-9 -]+$/.test(account) || !/^\d{6,25}$/.test(account.replace(/[ -]/g, ''))) {
    throw new Error('Sila semak nombor akaun. Gunakan digit, ruang atau sengkang.');
  }

  const updates = { PAYMENT_BANK_NAME: name, PAYMENT_BANK_HOLDER: holder, PAYMENT_BANK_ACCOUNT: account };
  let parts = [];
  if (input.qr != null) {
    const { mimeType, base64 } = input.qr;
    if (!['image/jpeg', 'image/png'].includes(mimeType) || typeof base64 !== 'string' ||
        !base64.length || base64.length > 160000 || base64.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) ||
        !(mimeType === 'image/png' ? base64.startsWith('iVBORw0KGgo') : base64.startsWith('/9j/'))) {
      throw new Error('Pilih imej QR dalam format JPG atau PNG sehingga 120 KB.');
    }
    parts = base64.match(/.{1,8000}/g);
    updates.PAYMENT_QR_PARTS = String(parts.length);
    updates.PAYMENT_QR_MIME = mimeType;
  }

  if ((props.getProperty('PAYMENT_SETTINGS_REVISION') || '') !== input.revision) {
    throw new Error('Tetapan bayaran sudah berubah. Muat semula sebelum menyimpan.');
  }
  if (parts.length) {
    const oldCount = Math.min(20, Number(props.getProperty('PAYMENT_QR_PARTS')) || 0);
    for (let index = 0; index < Math.max(parts.length, oldCount); index++) {
      updates['PAYMENT_QR_' + (index + 1)] = parts[index] || '';
    }
  }
  updates.PAYMENT_SETTINGS_REVISION = Utilities.getUuid();
  return updates;
}

function saveAdminPaymentSettings_(input) {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    props.setProperties(preparePaymentSettings_(props, input));
    return { ...readPaymentSettings_(props), editable: true };
  } finally {
    lock.releaseLock();
  }
}

function validateCampaignChurches_(map) {
  if (!map || typeof map !== 'object') throw new Error('Sila semak senarai zon tempatan.');
  const rows = Array.isArray(map) ? map : Object.entries(map);
  const seenZones = new Set([OUTSIDE_ZONE.toLowerCase(), '__proto__', 'constructor', 'prototype']);
  const result = Object.fromEntries(rows.map(row => {
    if (!Array.isArray(row) || row.length !== 2 || !Array.isArray(row[1])) {
      throw new Error('Sila semak senarai gereja mengikut zon tempatan.');
    }
    const zone = requiredText_(row[0], 'nama zon', 80).replace(/\s+/g, ' ');
    const zoneKey = zone.toLowerCase();
    if (seenZones.has(zoneKey)) throw new Error('Nama zon sudah digunakan atau dikhaskan.');
    seenZones.add(zoneKey);
    const seen = new Set();
    const churches = row[1].map(value => {
      const name = requiredText_(value, 'nama gereja atau chapel', 100).replace(/\s+/g, ' ');
      const key = name.toLowerCase();
      if (seen.has(key)) throw new Error('Chapel sudah ada dalam ' + zone + '.');
      seen.add(key);
      return name;
    });
    return [zone, churches];
  }));
  if (JSON.stringify(result).length > 2000) throw new Error('Senarai zon dan chapel sudah mencapai had simpanan.');
  return result;
}

function appendCampaignChurches_(current, additions) {
  if (additions === undefined || (Array.isArray(additions) && !additions.length)) return current;
  if (!Array.isArray(additions) || additions.length > 12) throw new Error('Tambah sehingga 12 chapel setiap kali simpan.');
  const result = Object.fromEntries(Object.entries(current).map(([zone, churches]) => [zone, [...churches]]));
  for (const addition of additions) {
    const zone = addition?.zone;
    if (!Object.prototype.hasOwnProperty.call(result, zone)) throw new Error('Sila pilih zon tempatan.');
    result[zone].push(addition?.name);
  }
  return validateCampaignChurches_(result);
}

function getPublicCampaign() {
  const settings = campaignSettings_();
  const { name, holder, account, qrImage, qrCrop } = readPaymentSettings_(PropertiesService.getScriptProperties());
  const bank = name && holder && account ? { name, holder, account, qrImage, qrCrop } : null;
  const branding = Object.fromEntries(Object.keys(CAMPAIGN_BRANDING).map(key => [key, settings[key]]));
  return { campaignId: settings.campaignId || '', bank, branding, mockupViews: Object.keys(settings.mockupFiles || {}), zoneChurches: settings.zoneChurches, title: settings.title, pickup: settings.pickup, end: settings.end, contacts: settings.contacts, prices: settings.prices, variants: settings.variants, ...campaignAvailability_(settings) };
}

function serializeAdminDirectory_(directory) {
  const json = JSON.stringify(directory);
  const byteLength = encodeURIComponent(json).replace(/%[0-9A-F]{2}/g, 'x').length;
  if (byteLength > 8000) throw new Error('Senarai admin sudah mencapai had simpanan.');
  return json;
}

function adminRoster_(props, directory) {
  const primary = props.getProperty('PRIMARY_ADMIN_EMAIL') || '';
  const managedEmails = new Set(directory.staff.map(record => record.email));
  const legacy = legacyAdminEmails_(props).filter(email => email !== primary && !managedEmails.has(email))
    .map(email => ({ email, name: email, username: '', role: 'Pentadbir', active: true }));
  return [...directory.staff, ...legacy];
}

function readAdminAccess_() {
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  const props = PropertiesService.getScriptProperties();
  const email = props.getProperty('PRIMARY_ADMIN_EMAIL');
  if (!email || adminEmail_() !== email) return { editable: false };
  return adminAccessView_(props, adminDirectory_(props), email);
}

function adminAccessView_(props, directory, email) {
  return {
    editable: true,
    sharedPinEnabled: Boolean(sharedAdminPin_(props)),
    managementPinConfigured: Boolean(adminManagementPin_(props)),
    managementUnlocked: hasAdminManagementSession_(email, adminManagementPin_(props)),
    revision: directory.revision,
    primary: {
      email, username: primaryAdminUsername_(props),
      name: directory.profile.name || 'Titus',
      role: directory.profile.role || 'Admin Utama',
      phone: directory.profile.phone || ''
    },
    staff: adminRoster_(props, directory).map(record => ({
      email: record.email, name: record.name, username: record.username, role: record.role, active: record.active,
      date: record.date || '', pinState: record.temporary ? 'Sementara' : (record.hash || sharedAdminPin_(props)) ? 'Aktif' : 'Belum ditetapkan'
    }))
  };
}

function validateAdminUsername_(value) {
  const username = requiredText_(value, 'nama pengguna', 40).replace(/^@/, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/.test(username)) {
    throw new Error('Nama pengguna mesti 2 hingga 40 aksara. Gunakan huruf, nombor, titik, sengkang atau garis bawah.');
  }
  return username;
}

function adminManagementPin_(props) {
  const salt = props.getProperty('ADMIN_MANAGEMENT_PIN_SALT');
  const hash = props.getProperty('ADMIN_MANAGEMENT_PIN_HASH');
  return salt && hash ? { salt, hash, attemptsKey: 'ADMIN_MANAGEMENT_PIN_ATTEMPTS' } : null;
}

function adminManagementSessionKey_(email) {
  return 'management:' + adminPinSessionKey_(email);
}

function hasAdminManagementSession_(email, profile) {
  return Boolean(profile && CacheService.getScriptCache().get(adminManagementSessionKey_(email)) === profile.hash);
}

function pinMatchesProfile_(pin, profile) {
  return Boolean(profile?.salt && profile.hash && pinDigest_(profile.salt + pin) === profile.hash);
}

function unlockAdminManagement(pin) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const email = props.getProperty('PRIMARY_ADMIN_EMAIL');
    if (!email || adminEmail_() !== email || !isAdmin_()) throw new Error('Log masuk semula sebagai admin utama.');
    const profile = adminManagementPin_(props);
    if (!profile) throw new Error('Tetapkan PIN Induk dahulu.');
    verifyAdminPin_(props, profile, pin);
    CacheService.getScriptCache().put(adminManagementSessionKey_(email), profile.hash, 3600);
    return adminAccessView_(props, adminDirectory_(props), email);
  } finally {
    lock.releaseLock();
  }
}

function saveAdminAccess_(input) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const props = PropertiesService.getScriptProperties();
    const primary = props.getProperty('PRIMARY_ADMIN_EMAIL');
    if (!primary || adminEmail_() !== primary) {
      throw new Error('Log masuk dengan akaun Google admin utama untuk mengurus pentadbir.');
    }
    if (!input || typeof input.revision !== 'string') throw new Error('Muat semula tetapan akses.');
    const directory = adminDirectory_(props);
    if (directory.revision !== input.revision) throw new Error('Tetapan akses sudah berubah. Muat semula dahulu.');
    if (!isAdmin_()) throw new Error('Sesi Panel Admin tamat. Log masuk semula.');
    const panelPin = adminPinProfile_(props, primary);
    const master = adminManagementPin_(props);
    const action = input.action;
    if (!master && action !== 'masterPin') throw new Error('Tetapkan PIN Induk dahulu.');
    if (action === 'add' && input.currentPin === undefined) {
      if (!hasAdminManagementSession_(primary, master)) return { requireCurrentPin: true };
    } else {
      verifyAdminPin_(props, master || panelPin, input.currentPin);
      if (master) CacheService.getScriptCache().put(adminManagementSessionKey_(primary), master.hash, 3600);
    }
    const values = {};
    const emails = legacyAdminEmails_(props);
    const roster = adminRoster_(props, directory);

    if (action === 'profile') {
      const username = validateAdminUsername_(input.username);
      if (roster.some(staff => staff.username.toLowerCase() === username.toLowerCase())) {
        throw new Error('Nama pengguna sudah digunakan.');
      }
      const phone = String(input.phone || '').trim();
      if (phone && (phone.length > 25 || !/^\+?[0-9 ()-]+$/.test(phone))) throw new Error('Sila semak nombor telefon.');
      directory.profile = { name: requiredText_(input.name, 'nama penuh', 90),
        role: requiredText_(input.role, 'jawatan', 90), phone };
      values.PRIMARY_ADMIN_USERNAME = username;
    } else if (action === 'sharedPin') {
      const credentials = newAdminPin_(input.pin);
      if (pinMatchesProfile_(input.pin, master)) throw new Error('PIN Panel Admin mesti berbeza daripada PIN Induk.');
      Object.assign(values, {
        PRIMARY_ADMIN_PIN_SALT: credentials.salt,
        PRIMARY_ADMIN_PIN_HASH: credentials.hash,
        SHARED_ADMIN_PIN_SALT: credentials.salt,
        SHARED_ADMIN_PIN_HASH: credentials.hash
      });
      for (const record of directory.staff) {
        delete record.salt;
        delete record.hash;
        record.temporary = false;
        record.sessionEpoch = Utilities.getUuid();
      }
    } else if (action === 'masterPin') {
      const credentials = newAdminPin_(input.pin);
      if ([panelPin, sharedAdminPin_(props), ...directory.staff].some(profile => pinMatchesProfile_(input.pin, profile))) {
        throw new Error('PIN Induk mesti berbeza daripada PIN Panel Admin.');
      }
      if (pinMatchesProfile_(input.pin, master)) throw new Error('Pilih PIN yang berbeza daripada PIN Induk semasa.');
      values.ADMIN_MANAGEMENT_PIN_SALT = credentials.salt;
      values.ADMIN_MANAGEMENT_PIN_HASH = credentials.hash;
    } else {
      const email = requiredText_(input.email, 'e-mel Google', 160).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email === primary) throw new Error('Sila masukkan e-mel staf yang sah.');
      const existing = roster.find(record => record.email === email);
      const index = directory.staff.findIndex(record => record.email === email);
      if (action === 'add') {
        if (existing) throw new Error('E-mel sudah didaftarkan.');
        const username = validateAdminUsername_(input.username);
        if ([primaryAdminUsername_(props), ...roster.map(staff => staff.username)]
          .some(name => name.toLowerCase() === username.toLowerCase())) throw new Error('Nama pengguna sudah digunakan.');
        if (!sharedAdminPin_(props) && pinMatchesProfile_(input.pin, master)) throw new Error('PIN petugas mesti berbeza daripada PIN Induk.');
        const pin = sharedAdminPin_(props) ? {} : { ...newAdminPin_(input.pin), temporary: true };
        directory.staff.push({
          email, username, name: requiredText_(input.name, 'nama petugas', 90), role: requiredText_(input.role, 'peranan petugas', 90),
          ...pin, active: true,
          date: Utilities.formatDate(new Date(), 'Asia/Kuala_Lumpur', 'yyyy-MM-dd')
        });
      } else {
        if (!existing) throw new Error('Pentadbir tidak ditemui.');
        if (action === 'remove') {
          if (index >= 0) directory.staff.splice(index, 1);
          values.ADMIN_EMAILS = emails.filter(item => item !== email).join(',');
        } else {
          const record = { ...existing };
          if (action === 'edit') {
            const nextEmail = requiredText_(input.newEmail, 'e-mel Google', 160).toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) || nextEmail === primary) {
              throw new Error('Sila semak e-mel Google.');
            }
            const otherStaff = roster.filter(staff => staff.email !== email);
            if (otherStaff.some(staff => staff.email === nextEmail)) throw new Error('E-mel sudah didaftarkan.');
            const username = validateAdminUsername_(input.username);
            if ([primaryAdminUsername_(props), ...otherStaff.map(staff => staff.username)]
              .some(name => name.toLowerCase() === username.toLowerCase())) throw new Error('Nama pengguna sudah digunakan.');
            Object.assign(record, {
              email: nextEmail, username,
              name: requiredText_(input.name, 'nama petugas', 90),
              role: requiredText_(input.role, 'peranan petugas', 90)
            });
            if (nextEmail !== email || username !== existing.username) record.sessionEpoch = Utilities.getUuid();
            if (nextEmail !== email) values.ADMIN_EMAILS = emails.filter(item => item !== email).join(',');
          } else if (action === 'suspend' || action === 'activate') {
            record.active = action === 'activate';
            if (!record.active && (record.hash || sharedAdminPin_(props))) record.sessionEpoch = Utilities.getUuid();
          } else if (action === 'useSharedPin') {
            if (!sharedAdminPin_(props)) throw new Error('PIN lalai belum ditetapkan.');
            delete record.salt;
            delete record.hash;
            record.temporary = false;
            record.sessionEpoch = Utilities.getUuid();
            props.deleteProperty('STAFF_PIN_ATTEMPTS_' + pinDigest_(email));
          } else if (action === 'resetPin') {
            if (!record.username) {
              record.username = validateAdminUsername_(input.username);
              if ([primaryAdminUsername_(props), ...roster.map(staff => staff.username)]
                .some(name => name.toLowerCase() === record.username.toLowerCase())) throw new Error('Nama pengguna sudah digunakan.');
            }
            if (pinMatchesProfile_(input.pin, master)) throw new Error('PIN petugas mesti berbeza daripada PIN Induk.');
            Object.assign(record, newAdminPin_(input.pin), { temporary: true });
          } else throw new Error('Tindakan akses tidak sah.');
          if (index >= 0) directory.staff[index] = record;
          else directory.staff.push(record);
        }
      }
    }

    directory.revision = Utilities.getUuid();
    values.ADMIN_DIRECTORY = serializeAdminDirectory_(directory);
    props.setProperties(values);
    if (action === 'sharedPin') return { reauthenticate: true };
    return adminAccessView_(props, directory, primary);
  } finally {
    lock.releaseLock();
  }
}

function getAdminCampaign(section) {
  if (section === 'access') return readAdminAccess_();
  if (section === 'payment') return getAdminPaymentSettings_();
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  const settings = campaignSettings_();
  const props = PropertiesService.getScriptProperties();
  return { ...settings, ...campaignAvailability_(settings), productEditable: canEditPaymentSettings_(props), driveFolders: projectDriveLinks_(props) };
}

function validCampaignDate_(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateCampaignContacts_(contacts) {
  if (!Array.isArray(contacts) || contacts.length > 8) {
    throw new Error('Simpan maksimum 8 orang PIC.');
  }
  return contacts.map(contact => {
    const name = requiredText_(contact?.name, 'nama PIC', 90);
    const role = requiredText_(contact?.role, 'peranan PIC', 90);
    const value = requiredText_(contact?.phone, 'nombor WhatsApp PIC', 25);
    let digits = value.replace(/[\s()-]/g, '');
    if (digits.startsWith('0')) digits = '+60' + digits.slice(1);
    if (/^60\d+$/.test(digits)) digits = '+' + digits;
    if (!/^\+[1-9]\d{7,14}$/.test(digits)) {
      throw new Error('Semak nombor WhatsApp PIC. Gunakan nombor Malaysia atau kod negara seperti +60.');
    }
    return { name, role, phone: digits };
  });
}

function removeCampaignMockup(slot, revision) {
  if (!isAdmin_() || !canEditPaymentSettings_(PropertiesService.getScriptProperties())) {
    throw new Error('Hanya admin utama boleh membuang gambar mockup.');
  }
  if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot)) throw new Error('Pandangan mockup tidak sah.');
  const { title, pickup, start, end, closedMessage, open } = campaignSettings_();
  const result = saveAdminCampaign({
    title, pickup, start, end, closedMessage, open, revision,
    ['mockup_' + slot]: '', mockupChanges: { [slot]: null }
  });
  return { revision: result.revision, mockupFiles: result.mockupFiles, cleanupPending: result.mockupCleanupPending };
}

function saveAdminCampaign(input) {
  if (input?.adminAccess) return saveAdminAccess_(input.adminAccess);
  if (input?.paymentSettings && input.open === undefined) return saveAdminPaymentSettings_(input.paymentSettings);
  if (!isAdmin_()) throw new Error('Akses panel admin ditolak.');
  if (!input || typeof input.open !== 'boolean' || typeof input.revision !== 'string' ||
      !validCampaignDate_(input.start) || !validCampaignDate_(input.end) ||
      (input.start && input.end && input.start > input.end)) {
    throw new Error('Semak tarikh mula dan tutup tempahan.');
  }
  const next = {
    title: requiredText_(input.title, 'tajuk kempen', 120),
    pickup: requiredText_(input.pickup, 'lokasi pengambilan', 180),
    start: input.start,
    end: input.end,
    closedMessage: requiredText_(input.closedMessage, 'mesej penutupan', 450),
    open: input.open,
    revision: Utilities.getUuid()
  };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const current = campaignSettings_();
    if (current.revision !== input.revision) {
      throw new Error('Tetapan sudah berubah. Muat semula halaman dan cuba lagi.');
    }
    const props = PropertiesService.getScriptProperties();
    const productEditable = canEditPaymentSettings_(props);
    if (current.campaignId) {
      next.campaignId = current.campaignId;
      next.campaignSheetLabel = current.campaignSheetLabel;
    }
    for (const [key, field] of Object.entries(CAMPAIGN_BRANDING)) {
      const value = input[key] === undefined ? current[key] : input[key];
      if (typeof value !== 'string' || value.trim().length > field.max) {
        throw new Error('Semak panjang teks penjenamaan borang.');
      }
      const text = value.trim();
      if (field.kind && text !== current[key] && !productEditable) {
        throw new Error('Hanya admin utama boleh mengubah mockup dan carta saiz.');
      }
      if (field.kind === 'url' && text && !/^https:\/\/[^\s]+$/i.test(text)) {
        throw new Error('Gunakan pautan HTTPS untuk imej dan PDF.');
      }
      if (field.kind === 'toggle' && text !== '' && text !== 'on') throw new Error('Pilihan paparan tidak sah.');
      if (field.kind === 'measurement' && !text) throw new Error('Lengkapkan semua ukuran dalam carta saiz.');
      next[key] = text;
    }
    const churches = input.zoneChurches === undefined ? current.zoneChurches : validateCampaignChurches_(input.zoneChurches);
    next.zoneChurches = appendCampaignChurches_(churches, input.newChurches);
    next.contacts = input.contacts === undefined ? current.contacts : validateCampaignContacts_(input.contacts);
    next.prices = input.prices === undefined ? current.prices : validateCampaignPrices_(input.prices);
    next.variants = input.variants === undefined ? current.variants : validateCampaignVariants_(input.variants);
    const changes = validateMockupChanges_(input.mockupChanges);
    if (changes.length && !productEditable) throw new Error('Hanya admin utama boleh mengurus gambar mockup.');
    next.mockupFiles = { ...(current.mockupFiles || {}) };
    const oldFiles = [];
    for (const [slot, image] of changes) {
      if (next.mockupFiles[slot]) oldFiles.push(next.mockupFiles[slot]);
      delete next.mockupFiles[slot];
      if (image) next['mockup_' + slot] = '';
    }
    const serialize = () => JSON.stringify(next, (key, value) => {
      const field = CAMPAIGN_BRANDING[key];
      return field?.kind && value === field.value ? undefined : value;
    });
    const checkSize = campaign => {
      if (encodeURIComponent(campaign).replace(/%[0-9A-F]{2}/g, 'x').length <= 9000) return;
      throw new Error('Tetapan terlalu panjang untuk disimpan. Pendekkan teks atau senarai dan cuba semula.');
    };
    checkSize(serialize());
    const payment = input.paymentSettings ? preparePaymentSettings_(props, input.paymentSettings) : {};
    const created = [];
    try {
      if (changes.some(([, image]) => image)) {
        const { mockups } = setupProjectDrive_(props);
        for (const [slot, image] of changes) {
          if (!image) continue;
          const blob = Utilities.newBlob(image.bytes, image.mimeType, image.name);
          const file = Drive.Files.create({ name: image.name, parents: [mockups], mimeType: image.mimeType }, blob, { fields: 'id' });
          created.push(file.id);
          next.mockupFiles[slot] = file.id;
        }
      }
      const campaign = serialize();
      checkSize(campaign);
      if (oldFiles.length) {
        const queued = JSON.parse(props.getProperty('MOCKUP_TRASH_QUEUE') || '[]');
        payment.MOCKUP_TRASH_QUEUE = JSON.stringify([...new Set([...queued, ...oldFiles])]);
      }
      if (Object.keys(payment).length) props.setProperties({ ...payment, CAMPAIGN_SETTINGS: campaign });
      else props.setProperty('CAMPAIGN_SETTINGS', campaign);
    } catch (error) {
      for (const id of created) trashMockup_(id);
      throw error;
    }
    const output = { ...next, ...campaignAvailability_(next), productEditable, driveFolders: projectDriveLinks_(props) };
    try {
      output.mockupCleanupPending = flushMockupTrash_(props);
    } catch (error) {
      output.mockupCleanupPending = true;
      console.warn('Pembersihan mockup belum selesai: ' + error.message);
    }
    if (input.paymentSettings) output.paymentSettings = { ...readPaymentSettings_(props), editable: true };
    return output;
  } finally {
    lock.releaseLock();
  }
}

const CAMPAIGN_TAB_SUFFIXES = { orders: ' · Tempahan', items: ' · Item Tempahan', audit: ' · Audit' };
const LEGACY_CAMPAIGN_LABEL = 'Divine Mercy Vol. 2';

function namedCampaignTabs_(label) {
  return Object.fromEntries(Object.entries(CAMPAIGN_TAB_SUFFIXES).map(([key, suffix]) => [key, label + suffix]));
}

function campaignTabs_(spreadsheet, settings = campaignSettings_()) {
  if (settings.campaignSheetLabel) return namedCampaignTabs_(settings.campaignSheetLabel);
  return spreadsheet.getSheetByName('Tempahan')
    ? { orders: 'Tempahan', items: 'Item Tempahan', audit: AUDIT_SHEET }
    : namedCampaignTabs_(LEGACY_CAMPAIGN_LABEL);
}

function listCampaignTabs() {
  const spreadsheet = openAdminSpreadsheet_();
  const settings = campaignSettings_();
  const active = campaignTabs_(spreadsheet, settings);
  const link = name => {
    const sheet = spreadsheet.getSheetByName(name);
    return sheet ? spreadsheet.getUrl() + '#gid=' + sheet.getSheetId() : '';
  };
  const suffix = CAMPAIGN_TAB_SUFFIXES.orders;
  const history = spreadsheet.getSheets().map(sheet => sheet.getName())
    .filter(name => name.endsWith(suffix) && name !== active.orders)
    .map(name => {
      const label = name.slice(0, -suffix.length);
      const tabs = namedCampaignTabs_(label);
      return { title: label.replace(/ \[[a-f0-9]{12}\]$/, ''), orders: link(tabs.orders),
        items: link(tabs.items), audit: link(tabs.audit) };
    }).filter(campaign => campaign.items);
  const props = PropertiesService.getScriptProperties();
  return { active: settings.title, orders: link(active.orders), history,
    canCreate: adminEmail_() === props.getProperty('PRIMARY_ADMIN_EMAIL') };
}

function createShirtCampaign(title, revision) {
  const spreadsheet = openAdminSpreadsheet_();
  const props = PropertiesService.getScriptProperties();
  if (adminEmail_() !== props.getProperty('PRIMARY_ADMIN_EMAIL')) {
    throw new Error('Hanya admin utama boleh membuat kempen baju baharu.');
  }
  title = requiredText_(title, 'nama kempen baju', 80);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const current = campaignSettings_();
    if (current.revision !== revision) throw new Error('Kempen sudah berubah. Muat semula halaman dan cuba lagi.');
    if (current.title.toLowerCase() === title.toLowerCase()) throw new Error('Masukkan nama kempen baharu yang berbeza.');
    const campaignId = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify([revision, title]))
      .slice(0, 6).map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
    const cleanLabel = title.replace(/[\[\]:*?\/\\]/g, '-').slice(0, 65).trim();
    const campaignSheetLabel = cleanLabel + ' [' + campaignId + ']';
    const tabs = namedCampaignTabs_(campaignSheetLabel);
    const previous = campaignTabs_(spreadsheet, current);
    getOrderSheet_(spreadsheet, previous.orders, ORDER_COLUMNS);
    getOrderSheet_(spreadsheet, previous.items, ITEM_COLUMNS);
    const requests = [];
    if (previous.orders === 'Tempahan') {
      const legacy = namedCampaignTabs_(LEGACY_CAMPAIGN_LABEL);
      for (const key of Object.keys(legacy)) {
        const sheet = spreadsheet.getSheetByName(previous[key]);
        if (sheet) requests.push({ updateSheetProperties: {
          properties: { sheetId: sheet.getSheetId(), title: legacy[key] }, fields: 'title'
        } });
      }
    }
    const ids = new Set(spreadsheet.getSheets().map(sheet => sheet.getSheetId()));
    let id = 13004;
    for (const [key, columns] of [['orders', ORDER_COLUMNS], ['items', ITEM_COLUMNS], ['audit', AUDIT_COLUMNS]]) {
      if (spreadsheet.getSheetByName(tabs[key])) {
        getOrderSheet_(spreadsheet, tabs[key], columns);
        continue;
      }
      while (ids.has(id)) id++;
      requests.push({ addSheet: { properties: { sheetId: id, title: tabs[key],
        gridProperties: { frozenRowCount: 1 } } } }, appendRows_(id, [columns]));
      ids.add(id);
    }
    const previousKey = current.campaignId || 'divine_mercy';
    const raw = props.getProperty('CAMPAIGN_SETTINGS') || '{}';
    const next = {
      ...JSON.parse(raw), title, campaignId, campaignSheetLabel, revision: Utilities.getUuid(),
      start: '', end: '', open: false, closedMessage: 'Tempahan belum dibuka.',
      heroTitle: '', brandName: /divine mercy/i.test(current.brandName) ? 'Sistem Tempahan Baju' : current.brandName,
      brandTag: '', heroBadge: '', footerService: 'Sistem Pengurusan Tempahan Baju', welcome: 'Selamat datang. Sila semak pilihan baju dan lokasi serahan anda.',
      mockupFiles: {}, chartPdf: '', chartVisible: '', shirtFabric: ''
    };
    for (const key of Object.keys(CAMPAIGN_BRANDING)) {
      if (key.startsWith('measure_')) delete next[key];
      if (key.startsWith('mockup_')) next[key] = '';
    }
    const encoded = JSON.stringify(next);
    if (Utilities.newBlob(encoded).getBytes().length > 9000) throw new Error('Tetapan kempen terlalu panjang.');
    if (requests.length) Sheets.Spreadsheets.batchUpdate({ requests }, spreadsheet.getId());
    props.setProperties({
      ['CAMPAIGN_ARCHIVE_' + previousKey]: raw,
      CAMPAIGN_SETTINGS: encoded
    });
    return { title };
  } finally {
    lock.releaseLock();
  }
}
