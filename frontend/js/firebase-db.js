/**
 * Lapisan Sambungan Firebase (Cloud Firestore + Firebase Storage + Firebase Auth)
 * untuk Sistem Tempahan Baju Divine Mercy.
 *
 * Ciri utama:
 * - Mengekalkan nama medan & kontrak data asal Apps Script (Borang.html & Admin.html).
 * - Penjanaan nombor tempahan secara atomik melalui Firestore runTransaction.
 * - Mampatan gambar resit di pelayar (Canvas, maks 800px, JPEG 0.6) sebelum muat naik.
 * - Kemas kini masa nyata (real-time) menggunakan onSnapshot untuk Panel Admin.
 * - Sokongan penuh untuk pautan resit Google Drive lama selepas migrasi.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Timestamp
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import {
  getStorage,
  ref,
  uploadBytes,
  getDownloadURL,
  getBytes,
  deleteObject
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-storage.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import { firebaseConfig, appOptions, isFirebaseConfigured } from './firebase-config.js';

// ============================================================================
// Pemalar Domain (Sama dengan apps-script/Code.gs)
// ============================================================================

export const OUTSIDE_ZONE = 'LUAR PAROKI KOTA BELUD';
export const ADMIN_STATUSES = ['Baharu', 'Pending', 'Disahkan', 'Sudah Diambil', 'Ditolak'];
export const MOCKUP_SLOTS = Object.freeze({
  front: 'Hadapan',
  back: 'Belakang',
  left: 'Lengan Kiri',
  right: 'Lengan Kanan'
});
export const RECEIPT_LIMIT = 5 * 1024 * 1024;
export const MOCKUP_LIMIT = 2 * 1024 * 1024;
export const SUPPLIER_FIELDS = [
  'po', 'factory', 'due', 'contact', 'fabric',
  'printing', 'instructions', 'unitCost', 'depositRate'
];

export const ZONE_DISPLAY_ORDER = [
  'ZON TAMBULION',
  'ZON PEKAN',
  'ZON TIMBANG',
  'ZON KELAWAT',
  'ZON PURAK OGIS',
  'ZON BANGKAHAK'
];

export const PARISH_ZONES_DATA = {
  'ZON TAMBULION': ['St Dominic Tambulion', 'St William Tempasuk 1', 'St Augustine Tempasuk 2'],
  'ZON PEKAN': ['St Edmund Kota Belud', 'St Cecelia Piasau', 'St Anastasia Ratau', 'St Flora Lasau Tintapon'],
  'ZON TIMBANG': ['St Joseph Mantanau', 'St Alphonsus Ulu Kukut', 'St Hilary Timbang', 'Salib Suci Dudar'],
  'ZON KELAWAT': ['St Thomas Kelawat', 'St Raphael Pompod', 'St John Vianney', 'St Anthony Pituru', 'St Francis Assisi'],
  'ZON PURAK OGIS': ['St William Purak Ogis', 'St Nancy Melangkap', 'St Cathrine Kebayau', 'St Martin Sogoh'],
  'ZON BANGKAHAK': ['Santa Maria Ratu Bangkahak', 'St John of the Cross Gonok', 'St Theresa Kalibungan', 'St Francis Xavier Sumsum']
};

function sortZoneChurches(zones) {
  const src = zones && typeof zones === 'object' ? zones : PARISH_ZONES_DATA;
  const entries = Object.entries(src).sort(([a], [b]) => {
    const ia = ZONE_DISPLAY_ORDER.indexOf(a.toUpperCase());
    const ib = ZONE_DISPLAY_ORDER.indexOf(b.toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, 'ms');
  });
  return Object.fromEntries(entries);
}

export const VARIANT_DEFAULTS = {
  categories: ['ADULT', 'KIDS'],
  collars: ['ROUND', 'POLO'],
  sleeves: ['SHORT', 'LONG'],
  adultSizes: ['2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', '6XL', '7XL', '8XL', '9XL', '10XL', '11XL', '12XL', '13XL', '14XL', '15XL'],
  kidsSizes: ['1-2', '3-4', '5-6', '7-8', '9-10', '11-12', '13-14'],
  largeSizes: ['5XL', '6XL', '7XL', '8XL', '9XL', '10XL', '11XL', '12XL', '13XL', '14XL', '15XL']
};

export const LEGACY_KIDS_SIZES = ['24', '26', '28', '30', '32'];

// Carta Saiz Rasmi Kilang R2 Tshirt & Heatpress Supply (Asian Unisex Full Sublimation, dalam Inci)
// Format setiap saiz: [Half Chest, Body Length, Short Sleeve, Long Sleeve]
export const DEFAULT_SIZE_CHART = {
  adult: {
    '2XS':  ['17"', '23"',    '7.25"',  '19"'],
    'XS':   ['18"', '25.5"',  '7.25"',  '20.5"'],
    'S':    ['19"', '26.5"',  '7.75"',  '21"'],
    'M':    ['20"', '27.5"',  '8.25"',  '22"'],
    'L':    ['21"', '28.5"',  '8.75"',  '22.5"'],
    'XL':   ['22"', '29.5"',  '9.25"',  '23"'],
    '2XL':  ['23"', '30.5"',  '9.75"',  '23.5"'],
    '3XL':  ['24"', '31.5"',  '10.25"', '24"'],
    '4XL':  ['25"', '32.5"',  '10.75"', '24.5"'],
    '5XL':  ['26"', '33.5"',  '11.25"', '25"'],
    '6XL':  ['27"', '33.75"', '11.25"', '25.5"'],
    '7XL':  ['28"', '34"',    '11.5"',  '26"'],
    '8XL':  ['29"', '34"',    '11.8"',  '26.3"'],
    '9XL':  ['30"', '34"',    '12.5"',  '26.5"'],
    '10XL': ['31"', '35"',    '13"',    '26.5"'],
    '11XL': ['32"', '35"',    '13.5"',  '26.5"'],
    '12XL': ['33"', '35"',    '14"',    '26.8"'],
    '13XL': ['34"', '35"',    '14.5"',  '26.8"'],
    '14XL': ['35"', '35"',    '15"',    '26.8"'],
    '15XL': ['36"', '35"',    '15"',    '26.8"']
  },
  kids: {
    '1-2':   ['11"', '17"',   '5"',   '16"'],
    '3-4':   ['12"', '17.5"', '5.5"', '16.5"'],
    '5-6':   ['13"', '18"',   '6"',   '17"'],
    '7-8':   ['14"', '19"',   '6.3"', '17.5"'],
    '9-10':  ['15"', '20.5"', '6.8"', '18"'],
    '11-12': ['16"', '22"',   '7.3"', '18.5"'],
    '13-14': ['17"', '23"',   '7.8"', '19"']
  }
};

function mergeSizeChart(savedChart) {
  const out = { adult: {}, kids: {} };
  for (const s of VARIANT_DEFAULTS.adultSizes) {
    const row = savedChart?.adult?.[s];
    out.adult[s] = Array.isArray(row) && row.length === 4
      ? row.map((v, i) => String(v || DEFAULT_SIZE_CHART.adult[s][i]).trim().slice(0, 20))
      : [...DEFAULT_SIZE_CHART.adult[s]];
  }
  for (const s of VARIANT_DEFAULTS.kidsSizes) {
    const row = savedChart?.kids?.[s];
    out.kids[s] = Array.isArray(row) && row.length === 4
      ? row.map((v, i) => String(v || DEFAULT_SIZE_CHART.kids[s][i]).trim().slice(0, 20))
      : [...DEFAULT_SIZE_CHART.kids[s]];
  }
  return out;
}

export const PRICE_DEFAULTS = { adult: 3000, kids: 3000, polo: 500, longSleeve: 500, large: 0 };

function normalizeSizeSurcharges(rawMap, fallbackLargeCents = 0, fallbackLargeSizes = []) {
  const out = {};
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const sz of VARIANT_DEFAULTS.adultSizes) {
      const val = Number(rawMap[sz] || 0);
      if (Number.isSafeInteger(val) && val > 0 && val <= 100000) out[sz] = val;
    }
    return out;
  }
  const flat = Number(fallbackLargeCents || 0);
  if (Number.isSafeInteger(flat) && flat > 0 && Array.isArray(fallbackLargeSizes)) {
    for (const sz of VARIANT_DEFAULTS.adultSizes) {
      if (fallbackLargeSizes.includes(sz)) out[sz] = flat;
    }
  }
  return out;
}

export const CAMPAIGN_DEFAULTS = {
  campaignId: '',
  prices: PRICE_DEFAULTS,
  variants: VARIANT_DEFAULTS,
  title: 'TEMPAHAN BAJU DIVINE MERCY VOL. 2',
  pickup: 'Foyer Gereja St. Edmund Kota Belud',
  start: '',
  end: '',
  open: true,
  closedMessage: 'Tempahan sedang ditutup.',
  contacts: [
    { name: 'Pn. Agnes Gomez', role: 'Urusetia Tempahan', phone: '+60128892110' },
    { name: 'En. Dominic Tan', role: 'Penyelaras Edaran & Belia', phone: '+60193425519' }
  ],
  zoneChurches: PARISH_ZONES_DATA,
  mockupFiles: {},
  revision: ''
};

export const CAMPAIGN_BRANDING = Object.freeze({
  mockup_front: { value: '', max: 500, kind: 'url' },
  view_front: { value: 'on', max: 2, kind: 'toggle' },
  mockup_back: { value: '', max: 500, kind: 'url' },
  view_back: { value: 'on', max: 2, kind: 'toggle' },
  mockup_left: { value: '', max: 500, kind: 'url' },
  view_left: { value: 'on', max: 2, kind: 'toggle' },
  mockup_right: { value: '', max: 500, kind: 'url' },
  view_right: { value: 'on', max: 2, kind: 'toggle' },
  shirtFabric: { value: '', max: 80, kind: 'text' },
  chartVisible: { value: 'on', max: 2, kind: 'toggle' },
  measure_5_0: { value: '48 cm', max: 30, kind: 'measurement' },
  measure_5_1: { value: '68 cm', max: 30, kind: 'measurement' },
  measure_5_2: { value: '41 cm', max: 30, kind: 'measurement' },
  measure_6_0: { value: '50 cm', max: 30, kind: 'measurement' },
  measure_6_1: { value: '70 cm', max: 30, kind: 'measurement' },
  measure_6_2: { value: '43 cm', max: 30, kind: 'measurement' },
  measure_7_0: { value: '53 cm', max: 30, kind: 'measurement' },
  measure_7_1: { value: '73 cm', max: 30, kind: 'measurement' },
  measure_7_2: { value: '45 cm', max: 30, kind: 'measurement' },
  measure_8_0: { value: '56 cm', max: 30, kind: 'measurement' },
  measure_8_1: { value: '75 cm', max: 30, kind: 'measurement' },
  measure_8_2: { value: '48 cm', max: 30, kind: 'measurement' },
  measure_9_0: { value: '58 - 63 cm', max: 30, kind: 'measurement' },
  measure_9_1: { value: '77 - 81 cm', max: 30, kind: 'measurement' },
  measure_9_2: { value: '50 - 54 cm', max: 30, kind: 'measurement' },
  measure_10_0: { value: '66 - 74 cm', max: 30, kind: 'measurement' },
  measure_10_1: { value: '83 - 87 cm', max: 30, kind: 'measurement' },
  measure_10_2: { value: '56 - 60 cm', max: 30, kind: 'measurement' },
  measure_0_0: { value: '33 cm', max: 30, kind: 'measurement' },
  measure_0_1: { value: '45 cm', max: 30, kind: 'measurement' },
  measure_0_2: { value: '29 cm', max: 30, kind: 'measurement' },
  measure_1_0: { value: '36 cm', max: 30, kind: 'measurement' },
  measure_1_1: { value: '49 cm', max: 30, kind: 'measurement' },
  measure_1_2: { value: '31 cm', max: 30, kind: 'measurement' },
  measure_2_0: { value: '39 cm', max: 30, kind: 'measurement' },
  measure_2_1: { value: '53 cm', max: 30, kind: 'measurement' },
  measure_2_2: { value: '33 cm', max: 30, kind: 'measurement' },
  measure_3_0: { value: '42 cm', max: 30, kind: 'measurement' },
  measure_3_1: { value: '57 cm', max: 30, kind: 'measurement' },
  measure_3_2: { value: '35 cm', max: 30, kind: 'measurement' },
  measure_4_0: { value: '44 cm', max: 30, kind: 'measurement' },
  measure_4_1: { value: '61 cm', max: 30, kind: 'measurement' },
  measure_4_2: { value: '37 cm', max: 30, kind: 'measurement' },
  chartPdf: { value: '', max: 500, kind: 'url' },
  footerOrganization: { max: 120, value: 'Paroki Divine Mercy Kota Belud' },
  footerLocation: { max: 200, value: 'Pusat Pengurusan Pastoral & Liturgi Keuskupan Agung Kota Kinabalu, Sabah.' },
  footerCopyright: { max: 160, value: '© 2025 Paroki Divine Mercy Kota Belud. Hak Cipta Terpelihara.' },
  footerService: { max: 200, value: 'Sistem Pengurusan Tempahan Vol. 2 · Dikelola oleh Jawatankuasa IT Paroki' },
  brandName: { max: 80, value: 'DIVINE MERCY' },
  brandTag: { max: 30, value: 'Vol. 2' },
  brandSubtitle: { max: 150, value: 'Sistem Tempahan Rasmi Paroki Kota Belud' },
  heroTitle: { max: 120, value: '' },
  heroBadge: { max: 100, value: 'Edisi Rasmi Paroki Kota Belud · Siri Vol. 2' },
  welcome: {
    max: 450,
    value: 'Shalom! Sila pilih saiz & kuantiti baju Divine Mercy Vol. 2 di bawah. Pastikan nombor telefon dan zon serahan adalah tepat bagi melancarkan edaran rasmi.'
  },
  cashGuideTitle: { max: 100, value: 'Panduan Pembayaran Tunai (Cash to PIC):' },
  cashGuideInstructions: {
    max: 500,
    value: 'Sila sediakan wang tunai yang secukupnya dan serahkan terus kepada PIC Tempahan Baju (Urusetia Tempahan).'
  },
  cashGuideConfirmation: { max: 250, value: 'Tempahan akan disemak oleh urus setia selepas bayaran diterima.' },
  buyerNote: {
    max: 250,
    value: 'Sahkan saiz & zon dengan teliti sebelum hantar. Resit bayaran diperlukan bagi pengesahan.'
  }
});

// ============================================================================
// Inisialisasi Firebase
// ============================================================================

let appInstance = null;
let dbInstance = null;
let storageInstance = null;
let authInstance = null;

function ensureFirebase() {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase belum dikonfigurasi. Sila isi frontend/js/firebase-config.js dahulu.');
  }
  if (!appInstance) {
    appInstance = initializeApp(firebaseConfig);
    dbInstance = getFirestore(appInstance);
    storageInstance = getStorage(appInstance);
    authInstance = getAuth(appInstance);
  }
  return { app: appInstance, db: dbInstance, storage: storageInstance, auth: authInstance };
}

const TELEGRAM_NOTIFY_URL = 'https://sistem-tempahan-baju.vercel.app/api/notify-telegram';

function notifyNewOrderTelegram(payload) {
  try {
    fetch(TELEGRAM_NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true
    }).catch(err => {
      console.warn('[Telegram] Gagal hantar notifikasi latar belakang:', err?.message || err);
    });
  } catch (err) {
    console.warn('[Telegram] Ralat notifikasi latar belakang:', err?.message || err);
  }
}

// ============================================================================
// Utiliti Umum (Tarikh Malaysia, UUID, Hash SHA-256, Validasi)
// ============================================================================

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function malaysiaTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}:${map.second}`;
}

function malaysiaDate(date = new Date()) {
  return malaysiaTimestamp(date).slice(0, 10);
}

export function orderReference(id) {
  const hexMatch = /^DM2-([0-9a-f]{8})[0-9a-f]+$/i.exec(id);
  if (hexMatch) return 'DM2-' + hexMatch[1].toUpperCase();
  return id;
}

export function auditReference(id) {
  const match = /^([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.exec(id);
  return match ? 'A-' + match[1].toUpperCase() : id;
}

async function sha256Base64(text) {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const arr = new Uint8Array(digest);
  let bin = '';
  for (const b of arr) bin += String.fromCharCode(b);
  return btoa(bin);
}

function requiredText(value, label, maxLength) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > maxLength) throw new Error('Sila semak ' + label + '.');
  return text;
}

function validCampaignDate(value) {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function campaignKeyFor(campaignId) {
  return campaignId || 'divine_mercy';
}

function sizeSurchargeFor(category, size, prices, largeSizes = VARIANT_DEFAULTS.largeSizes) {
  if (category !== 'ADULT') return 0;
  if (prices && prices.sizeSurcharges && typeof prices.sizeSurcharges === 'object') {
    return Number(prices.sizeSurcharges[size] || 0);
  }
  const extraSizes = Array.isArray(largeSizes) ? largeSizes : VARIANT_DEFAULTS.largeSizes;
  return extraSizes.includes(size) ? Number(prices?.large || 0) : 0;
}

function priceForItem(category, collarType, sleeveType, size, prices, largeSizes = VARIANT_DEFAULTS.largeSizes) {
  return (category === 'ADULT' ? prices.adult : prices.kids) +
    (collarType === 'POLO' ? prices.polo : 0) +
    (sleeveType === 'LONG' ? prices.longSleeve : 0) +
    sizeSurchargeFor(category, size, prices, largeSizes);
}

function campaignVariantAllowed(item, variants) {
  const adult = item.type.startsWith('Dewasa');
  return variants.categories.includes(adult ? 'ADULT' : 'KIDS') &&
    variants.collars.includes(item.collarType) &&
    variants.sleeves.includes(item.sleeveType) &&
    (adult ? variants.adultSizes : variants.kidsSizes).includes(item.size);
}

function campaignAvailability(settings) {
  if (!settings.open) return { acceptOrders: false, notice: settings.closedMessage };
  const today = malaysiaDate();
  if (settings.start && today < settings.start) {
    const [year, month, day] = settings.start.split('-');
    return { acceptOrders: false, notice: `Tempahan bermula pada ${day}/${month}/${year}.` };
  }
  if (settings.end && today > settings.end) {
    return { acceptOrders: false, notice: settings.closedMessage };
  }
  return { acceptOrders: true, notice: '' };
}

function defaultCampaignObject() {
  return {
    ...CAMPAIGN_DEFAULTS,
    ...Object.fromEntries(Object.entries(CAMPAIGN_BRANDING).map(([k, f]) => [k, f.value]))
  };
}

// ============================================================================
// Mampatan Gambar Resit di Pelayar (HTML5 Canvas: maks 800px, JPEG 0.6)
// ============================================================================

function base64ToUint8Array(base64) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function uint8ArrayToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

/**
 * Mampatkan resit imej (JPG/PNG) menggunakan HTML5 Canvas sebelum dimuat naik
 * ke Firebase Storage. Fail PDF dikekalkan tanpa ubah suai (maks 5 MB).
 */
export async function prepareReceiptForUpload(receipt) {
  if (!receipt) return null;
  const { mimeType, base64 } = receipt;
  const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
  if (!allowed.includes(mimeType) || typeof base64 !== 'string' || !base64.length) {
    throw new Error('Sila pilih resit PDF, JPG atau PNG sehingga 5 MB.');
  }

  const rawBytes = base64ToUint8Array(base64);
  if (rawBytes.length > RECEIPT_LIMIT) {
    throw new Error('Saiz fail resit melebihi 5 MB.');
  }

  if (mimeType === 'application/pdf') {
    return { blob: new Blob([rawBytes], { type: 'application/pdf' }), mimeType: 'application/pdf', extension: 'pdf' };
  }

  // Mampatkan imej JPG/PNG menggunakan Canvas (lebar maks 800px, kualiti 0.6)
  const dataUrl = `data:${mimeType};base64,${base64}`;
  const compressedBlob = await new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = appOptions.receiptMaxWidth || 800;
      const quality = appOptions.receiptJpegQuality || 0.6;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        blob => (blob ? resolve(blob) : reject(new Error('Gagal memampatkan gambar resit.'))),
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => reject(new Error('Sila pilih semula fail imej resit yang sah.'));
    img.src = dataUrl;
  });

  return { blob: compressedBlob, mimeType: 'image/jpeg', extension: 'jpg' };
}

// ============================================================================
// Pengesahan Pentadbir (Firebase Auth Google Sign-In + Sesi PIN 4-Digit)
// ============================================================================

const PIN_SESSION_KEY = 'dm_fb_admin_pin_session';
const MASTER_SESSION_KEY = 'dm_fb_admin_master_session';
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 jam

function readLocalSession(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || Date.now() > data.expiresAt) {
      sessionStorage.removeItem(key);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function writeLocalSession(key, value) {
  sessionStorage.setItem(key, JSON.stringify({ ...value, expiresAt: Date.now() + SESSION_TTL_MS }));
}

let adminContextCache = null;
let campaignSettingsCache = null;

export function clearLocalAdminSessions() {
  sessionStorage.removeItem(PIN_SESSION_KEY);
  sessionStorage.removeItem(MASTER_SESSION_KEY);
  adminContextCache = null;
  campaignSettingsCache = null;
}

export function onAdminAuthChanged(callback) {
  const { auth } = ensureFirebase();
  return onAuthStateChanged(auth, callback);
}

export async function signInAdminWithGoogle() {
  const { auth, db } = ensureFirebase();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  const email = (result.user?.email || '').trim().toLowerCase();
  if (!email) throw new Error('E-mel akaun Google tidak dapat dibaca.');
  const adminSnap = await getDoc(doc(db, 'admins', email));
  if (!adminSnap.exists() || adminSnap.data().active !== true) {
    await signOut(auth);
    throw new Error('Akaun Google ini belum didaftarkan sebagai pentadbir aktif.');
  }
  return { email, profile: adminSnap.data() };
}

async function getCurrentAdminContext({ forceRefresh = false } = {}) {
  const { auth, db } = ensureFirebase();
  const user = auth.currentUser;
  const email = (user?.email || '').trim().toLowerCase();
  if (!email) throw new Error('Sila log masuk dengan akaun Google pentadbir dahulu.');
  if (!forceRefresh && adminContextCache && adminContextCache.email === email && Date.now() < adminContextCache.expiresAt) {
    return { email, profile: adminContextCache.profile, security: adminContextCache.security };
  }
  const [adminSnap, secSnap] = await Promise.all([
    getDoc(doc(db, 'admins', email)),
    getDoc(doc(db, 'admin_security', 'config'))
  ]);
  if (!adminSnap.exists() || adminSnap.data().active !== true) {
    adminContextCache = null;
    throw new Error('Akses panel admin ditolak.');
  }
  const profile = adminSnap.data();
  const security = secSnap.exists() ? secSnap.data() : {};
  adminContextCache = { email, profile, security, expiresAt: Date.now() + 60 * 1000 };
  return { email, profile, security };
}

export async function getAdminAuthStatus() {
  const { auth, db } = ensureFirebase();
  const user = auth.currentUser;
  const email = (user?.email || '').trim().toLowerCase();
  if (!email) return { signedIn: false, isAdmin: false, pinVerified: false, needsTempPinChange: false };

  const adminSnap = await getDoc(doc(db, 'admins', email));
  if (!adminSnap.exists() || adminSnap.data().active !== true) {
    return { signedIn: true, email, isAdmin: false, pinVerified: false, needsTempPinChange: false };
  }
  const profile = adminSnap.data();

  return {
    signedIn: true,
    email,
    username: profile.username || email,
    name: profile.name || email,
    isAdmin: true,
    isPrimary: Boolean(profile.isPrimary),
    pinRequired: false,
    pinVerified: true,
    needsTempPinChange: false
  };
}

async function verifyPinWithLockout(db, adminRef, attemptsObj, salt, hash, pin) {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) {
    throw new Error('Masukkan PIN empat digit.');
  }
  if (!salt || !hash) throw new Error('PIN admin belum dikonfigurasi.');
  const now = Date.now();
  const count = attemptsObj?.until > now ? attemptsObj.count : 0;
  if (count >= 5) {
    throw new Error('Terlalu banyak percubaan. Cuba lagi selepas 15 minit.');
  }
  const digest = await sha256Base64(salt + pin);
  if (digest !== hash) {
    const nextAttempts = {
      count: count + 1,
      until: attemptsObj?.until > now ? attemptsObj.until : now + 15 * 60 * 1000
    };
    if (adminRef) {
      await updateDoc(adminRef, { attempts: nextAttempts, updatedAt: serverTimestamp() }).catch(() => {});
    }
    throw new Error('PIN tidak sepadan.');
  }
  if (adminRef && count > 0) {
    await updateDoc(adminRef, { attempts: null, updatedAt: serverTimestamp() }).catch(() => {});
  }
}

export async function unlockAdminPin(pin, identifier) {
  const { db } = ensureFirebase();
  const { email, profile, security } = await getCurrentAdminContext({ requirePin: false });
  if (identifier !== undefined && identifier !== '') {
    const clean = String(identifier).trim().toLowerCase().replace(/^@/, '');
    const uname = String(profile.username || '').trim().toLowerCase();
    if (clean !== email && clean !== uname) {
      throw new Error('E-mel atau nama pengguna tidak sepadan dengan akaun Google ini.');
    }
  }
  const salt = profile.pinSalt || security.sharedPinSalt;
  const hash = profile.pinHash || security.sharedPinHash;
  await verifyPinWithLockout(db, doc(db, 'admins', email), profile.attempts, salt, hash, pin);
  writeLocalSession(PIN_SESSION_KEY, {
    email,
    token: `${email}:${hash}:${profile.sessionEpoch || ''}`
  });
  return appOptions.adminUrl;
}

export async function changeTemporaryAdminPin(pin) {
  const { db } = ensureFirebase();
  const { email, profile } = await getCurrentAdminContext({ requirePin: false });
  if (!profile.temporary) throw new Error('Tiada PIN sementara yang perlu ditukar.');
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) throw new Error('Masukkan PIN empat digit.');
  if (profile.pinSalt && (await sha256Base64(profile.pinSalt + pin)) === profile.pinHash) {
    throw new Error('Pilih PIN yang berbeza daripada PIN sementara.');
  }
  const pinSalt = uuid();
  const pinHash = await sha256Base64(pinSalt + pin);
  await updateDoc(doc(db, 'admins', email), {
    pinSalt, pinHash, temporary: false, attempts: null, updatedAt: serverTimestamp()
  });
  writeLocalSession(PIN_SESSION_KEY, {
    email,
    token: `${email}:${pinHash}:${profile.sessionEpoch || ''}`
  });
  return appOptions.adminUrl;
}

function resolveAppUrl(relativeOrAbsolute) {
  try {
    return new URL(relativeOrAbsolute, window.location.href).href;
  } catch {
    return relativeOrAbsolute;
  }
}

export async function logoutAdmin() {
  const { auth } = ensureFirebase();
  clearLocalAdminSessions();
  await signOut(auth).catch(() => {});
  return resolveAppUrl(appOptions.buyerUrl);
}

// ============================================================================
// Tetapan Kempen & Borang Pembeli Awam
// ============================================================================

async function readCampaignSettings({ forceRefresh = false } = {}) {
  if (!forceRefresh && campaignSettingsCache && Date.now() < campaignSettingsCache.expiresAt) {
    return campaignSettingsCache.data;
  }
  const { db } = ensureFirebase();
  const snap = await getDoc(doc(db, 'settings', 'public_campaign'));
  const saved = snap.exists() ? snap.data() : {};
  const rawVariants = { ...VARIANT_DEFAULTS, ...(saved.variants || {}) };
  let variants = rawVariants;

  // Naik taraf automatik daripada senarai saiz lama (S–8XL, 24–32) kepada carta saiz rasmi kilang R2 (2XS–15XL, 1-2–13-14)
  if (saved.sizeChartVersion !== 'r2_v1') {
    const hasLegacyKids = Array.isArray(rawVariants.kidsSizes) && rawVariants.kidsSizes.every(s => LEGACY_KIDS_SIZES.includes(s));
    const prevLarge = Array.isArray(rawVariants.largeSizes) ? rawVariants.largeSizes : VARIANT_DEFAULTS.largeSizes;
    const upgradedLarge = prevLarge.includes('8XL')
      ? [...new Set([...prevLarge, '9XL', '10XL', '11XL', '12XL', '13XL', '14XL', '15XL'])]
      : prevLarge;
    variants = {
      ...rawVariants,
      adultSizes: [...VARIANT_DEFAULTS.adultSizes],
      kidsSizes: hasLegacyKids || !rawVariants.kidsSizes?.length ? [...VARIANT_DEFAULTS.kidsSizes] : rawVariants.kidsSizes,
      largeSizes: VARIANT_DEFAULTS.adultSizes.filter(s => upgradedLarge.includes(s))
    };
  }

  const mergedBasePrices = { ...PRICE_DEFAULTS, ...(saved.prices || {}) };
  const sizeSurcharges = normalizeSizeSurcharges(
    saved.prices?.sizeSurcharges,
    saved.prices?.large,
    variants.largeSizes
  );
  const prices = {
    adult: Number(mergedBasePrices.adult || 0),
    kids: Number(mergedBasePrices.kids || 0),
    polo: Number(mergedBasePrices.polo || 0),
    longSleeve: Number(mergedBasePrices.longSleeve || 0),
    large: 0,
    sizeSurcharges
  };
  variants = {
    ...variants,
    largeSizes: Object.keys(sizeSurcharges)
  };

  const data = {
    ...defaultCampaignObject(),
    ...saved,
    prices,
    variants,
    sizeChart: mergeSizeChart(saved.sizeChart),
    sizeChartVersion: saved.sizeChartVersion || 'r2_v1',
    zoneChurches: sortZoneChurches(saved.zoneChurches || PARISH_ZONES_DATA),
    mockupFiles: saved.mockupFiles || {}
  };
  campaignSettingsCache = { data, expiresAt: Date.now() + 15 * 1000 };
  return data;
}

async function readPaymentSettings() {
  const { db } = ensureFirebase();
  const snap = await getDoc(doc(db, 'settings', 'payment'));
  const saved = snap.exists() ? snap.data() : {};
  return {
    name: saved.name || '',
    holder: saved.holder || '',
    account: saved.account || '',
    qrImage: saved.qrImage || '',
    qrCrop: Boolean(saved.qrCrop),
    revision: saved.revision || ''
  };
}

export async function getPublicCampaign() {
  const [settings, payment] = await Promise.all([readCampaignSettings(), readPaymentSettings()]);
  const bank = payment.name && payment.holder && payment.account
    ? { name: payment.name, holder: payment.holder, account: payment.account, qrImage: payment.qrImage, qrCrop: payment.qrCrop }
    : null;
  const branding = Object.fromEntries(Object.keys(CAMPAIGN_BRANDING).map(key => [key, settings[key]]));
  return {
    campaignId: settings.campaignId || '',
    bank,
    branding,
    mockupViews: Object.keys(settings.mockupFiles || {}),
    zoneChurches: settings.zoneChurches,
    title: settings.title,
    pickup: settings.pickup,
    end: settings.end,
    contacts: settings.contacts,
    prices: settings.prices,
    variants: settings.variants,
    sizeChart: settings.sizeChart || mergeSizeChart(),
    ...campaignAvailability(settings)
  };
}

export async function getCampaignMockup(slot) {
  if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot)) return '';
  const settings = await readCampaignSettings();
  const url = settings.mockupFiles?.[slot] || settings['mockup_' + slot] || '';
  if (typeof url !== 'string' || !/^(https:\/\/|data:image\/)/i.test(url.trim())) return '';
  return url.trim();
}

export async function getOrderAvailability() {
  const settings = await readCampaignSettings();
  return campaignAvailability(settings).acceptOrders;
}

// ============================================================================
// Penghantaran Tempahan Pembeli (runTransaction Atomik + Mampatan Resit)
// ============================================================================

function receiptSlugForBuyer(rawName) {
  return String(rawName || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

const DELIVERY_METHODS = Object.freeze([
  'Chapel St. Dominic, Tambulion',
  'Paroki St. Edmund, Kota Belud',
  'Penghantaran melalui Pos (kos ditanggung oleh pembeli)'
]);
const POS_DELIVERY_METHOD = 'Penghantaran melalui Pos (kos ditanggung oleh pembeli)';
const COURIER_OPTIONS = Object.freeze([
  'Pos Laju',
  'Box Express (untuk di Sabah sahaja)'
]);

function validateOrderInput(input) {
  if (!input || typeof input.requestToken !== 'string' || !/^[a-f0-9-]{36}$/i.test(input.requestToken)) {
    throw new Error('Sesi borang tidak sah. Muat semula halaman.');
  }
  const fullName = requiredText(input.fullName, 'nama pembeli', 150);
  const phone = requiredText(input.phone, 'nombor telefon', 25);
  if (!/^\+?[\d ()-]+$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))) {
    throw new Error('Sila semak nombor telefon.');
  }
  const zone = requiredText(input.zone, 'zon tempahan', 80);
  const parish = zone === OUTSIDE_ZONE ? requiredText(input.parish, 'nama paroki asal', 150) : '';
  const church = requiredText(input.church, 'nama gereja atau chapel', 150);

  const deliveryMethod = typeof input.deliveryMethod === 'string' && DELIVERY_METHODS.includes(input.deliveryMethod.trim())
    ? input.deliveryMethod.trim()
    : '';
  if (!deliveryMethod) {
    throw new Error('Sila pilih satu Pilihan Pengambilan.');
  }
  const isPos = deliveryMethod === POS_DELIVERY_METHOD;
  const courier = isPos ? String(input.courier || '').trim() : '';
  const shippingAddress = isPos ? String(input.shippingAddress || '').trim() : '';
  const shippingNote = isPos ? String(input.shippingNote || '').trim() : '';
  if (isPos) {
    if (!COURIER_OPTIONS.includes(courier)) {
      throw new Error('Sila pilih kurier (Pos Laju atau Box Express untuk di Sabah sahaja).');
    }
    if (shippingAddress.length < 5 || shippingAddress.length > 500) {
      throw new Error('Sila isi alamat penghantaran penuh (minimum 5 aksara, maksimum 500 aksara).');
    }
    if (shippingNote.length > 300) {
      throw new Error('Sila hadkan nota tambahan penghantaran kepada 300 aksara.');
    }
  }
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 64) {
    throw new Error('Sila semak item dalam troli.');
  }

  const sizes = { ADULT: VARIANT_DEFAULTS.adultSizes, KIDS: VARIANT_DEFAULTS.kidsSizes };
  const items = input.items.map(item => {
    const { category, collarType, sleeveType, size, quantity } = item || {};
    if (!['ADULT', 'KIDS'].includes(category) || !sizes[category].includes(size) ||
        !['ROUND', 'POLO'].includes(collarType) || !['SHORT', 'LONG'].includes(sleeveType) ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      throw new Error('Varian atau kuantiti baju tidak sah.');
    }
    const unitPrice = item.quotedUnitPrice ?? priceForItem(category, collarType, sleeveType, size, PRICE_DEFAULTS);
    if (!Number.isSafeInteger(unitPrice) || unitPrice < 0 || unitPrice > 400000) {
      throw new Error('Harga item tempahan tidak sah.');
    }
    const type = [
      category === 'ADULT' ? 'Dewasa' : 'Kanak-kanak',
      collarType === 'POLO' ? 'Polo' : 'Round Neck',
      sleeveType === 'LONG' ? 'Lengan Panjang' : 'Lengan Pendek'
    ].join(' · ');
    return { type, category, collarType, sleeveType, size, quantity, unitPrice, subtotal: unitPrice * quantity };
  });

  const order = {
    requestToken: input.requestToken,
    fullName,
    phone,
    zone,
    parish,
    church,
    deliveryMethod,
    courier,
    shippingAddress,
    shippingNote,
    items
  };
  if (input.paymentMethod !== undefined) {
    if (!['CASH', 'TRANSFER'].includes(input.paymentMethod)) {
      throw new Error('Sila pilih kaedah pembayaran.');
    }
    const reference = input.paymentMethod === 'TRANSFER' && typeof input.paymentReference === 'string'
      ? input.paymentReference.trim() : '';
    if (reference.length > 100) throw new Error('Sila hadkan nombor rujukan kepada 100 aksara.');
    order.payment = { method: input.paymentMethod, reference };
  }
  return order;
}

export async function saveOrder(input, receipt) {
  const { db, storage } = ensureFirebase();
  const order = validateOrderInput(input);
  if (order.payment?.method === 'CASH' && receipt) {
    throw new Error('Sila pilih pindahan untuk melampirkan resit.');
  }
  if (order.payment?.method === 'TRANSFER' && !receipt) {
    throw new Error('Sila muat naik bukti pembayaran untuk pindahan bank.');
  }

  const settings = await readCampaignSettings();
  const campaignId = settings.campaignId || '';
  if ((input?.campaignId || '') !== campaignId) {
    throw new Error('Kempen sudah bertukar. Muat semula borang sebelum menghantar tempahan.');
  }
  if (!campaignAvailability(settings).acceptOrders) {
    throw new Error('Tempahan sedang ditutup.');
  }
  if (order.zone !== OUTSIDE_ZONE && (
    !Object.prototype.hasOwnProperty.call(settings.zoneChurches, order.zone) ||
    !settings.zoneChurches[order.zone].includes(order.church)
  )) {
    throw new Error('Sila pilih gereja atau chapel yang sepadan dengan zon anda.');
  }
  if (order.items.some(item => !campaignVariantAllowed(item, settings.variants))) {
    throw new Error('Pilihan baju sudah berubah.');
  }
  if (order.items.some(item => item.unitPrice !== priceForItem(
    item.category, item.collarType, item.sleeveType, item.size, settings.prices, settings.variants.largeSizes
  ))) {
    throw new Error('Harga tempahan sudah berubah.');
  }

  // 1. Mampatkan gambar resit di sisi pelayar sebelum transaksi
  const preparedReceipt = receipt ? await prepareReceiptForUpload(receipt) : null;

  // 2. Sahkan status tempahan masih dibuka & jana nombor siri secara atomik
  const campKey = campaignKeyFor(campaignId);
  const counterRef = doc(db, 'counters', `orders_${campKey}`);
  const campaignRef = doc(db, 'settings', 'public_campaign');
  const nextNumber = await runTransaction(db, async tx => {
    const [campSnap, snap] = await Promise.all([tx.get(campaignRef), tx.get(counterRef)]);
    if (campSnap.exists()) {
      const latestSettings = { ...defaultCampaignObject(), ...campSnap.data() };
      if ((latestSettings.campaignId || '') !== campaignId) {
        throw new Error('Kempen sudah bertukar. Muat semula borang sebelum menghantar tempahan.');
      }
      if (!campaignAvailability(latestSettings).acceptOrders) {
        throw new Error('Tempahan sedang ditutup.');
      }
    }
    const current = snap.exists() && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
    const next = current + 1;
    tx.set(counterRef, { lastNumber: next, updatedAt: serverTimestamp() });
    return next;
  });

  const prefix = appOptions.orderPrefix || 'DM2';
  const digits = appOptions.orderSerialDigits || 2;
  const orderId = `${prefix}-${String(nextNumber).padStart(digits, '0')}`;
  const timestamp = malaysiaTimestamp();
  const [year, month] = timestamp.slice(0, 7).split('-');

  // 3. Muat naik resit ke Firebase Storage (jika pindahan bank)
  // Nota: Jangan panggil getDownloadURL() di sini kerana storage.rules hanya membenarkan
  // pentadbir aktif membaca resit (allow read: if isActiveAdmin()). Panel Admin memuat turun
  // resit terus melalui receiptStoragePath menggunakan getBytes().
  const receiptUrl = '';
  let receiptStoragePath = '';
  let receiptMimeType = '';
  if (preparedReceipt) {
    const buyerSlug = receiptSlugForBuyer(order.fullName);
    const receiptFileBase = buyerSlug ? `Resit_${buyerSlug}_${orderId}` : orderId;
    receiptStoragePath = `receipts/${campKey}/${year}/${month}/${receiptFileBase}.${preparedReceipt.extension}`;
    const storageRef = ref(storage, receiptStoragePath);
    await uploadBytes(storageRef, preparedReceipt.blob, { contentType: preparedReceipt.mimeType });
    receiptMimeType = preparedReceipt.mimeType;
  }

  // 4. Simpan dokumen tempahan ke Cloud Firestore
  const totalPieces = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const totalAmountCents = order.items.reduce((sum, item) => sum + item.subtotal, 0);
  const totalDisplay = (totalAmountCents / 100).toFixed(2);

  await setDoc(doc(db, 'orders', orderId), {
    id: orderId,
    orderRef: orderId,
    serialNumber: nextNumber,
    campaignId,
    requestToken: order.requestToken,
    date: timestamp,
    timestamp,
    name: order.fullName,
    fullName: order.fullName,
    phone: order.phone,
    zone: order.zone,
    parish: order.parish,
    church: order.church,
    deliveryMethod: order.deliveryMethod,
    courier: order.courier,
    shippingAddress: order.shippingAddress,
    shippingNote: order.shippingNote,
    total: totalDisplay,
    totalAmountCents,
    totalPieces,
    status: 'Baharu',
    paymentMethod: order.payment?.method || 'CASH',
    paymentReference: order.payment?.reference || '',
    receiptUrl,
    receiptStoragePath,
    receiptMimeType,
    picNote: '',
    items: order.items.map(({ type, collarType, sleeveType, size, quantity, unitPrice, subtotal }) => ({
      type, collarType, sleeveType, size, quantity, unitPrice, subtotal
    })),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  // Notifikasi Telegram latar belakang (tidak pernah sekat atau gagal tempahan pembeli)
  notifyNewOrderTelegram({
    orderId,
    timestamp,
    fullName: order.fullName,
    phone: order.phone,
    zone: order.zone,
    parish: order.parish,
    church: order.church,
    deliveryMethod: order.deliveryMethod,
    courier: order.courier,
    shippingAddress: order.shippingAddress,
    shippingNote: order.shippingNote,
    totalPieces,
    totalAmountCents,
    total: totalDisplay,
    paymentMethod: order.payment?.method || 'CASH',
    hasReceipt: Boolean(receiptStoragePath),
    items: order.items.map(({ type, size, quantity }) => ({ type, size, quantity }))
  });

  return {
    orderId,
    orderRef: orderId,
    timestamp,
    fullName: order.fullName,
    phone: order.phone,
    parishZone: [order.zone, order.parish, order.church].filter(Boolean).join(' · '),
    deliveryMethod: order.deliveryMethod,
    courier: order.courier,
    shippingAddress: order.shippingAddress,
    shippingNote: order.shippingNote,
    totalPieces,
    totalAmountCents,
    items: order.items
  };
}

// ============================================================================
// Panel Admin: Senarai Tempahan & Kemas Kini Masa Nyata (onSnapshot)
// ============================================================================

// 10 tempahan awal (13 helai · RM468.00) yang kutipannya sudah diserahkan kepada Bendahari.
// Tidak termasuk 3 tempahan belum bayar: DM2-01 (Andrian Kogu), DM2-03 (Mulan), DM2-05 (Tuyung).
const INITIAL_TREASURER_SETTLED_IDS = new Set([
  'DM2-02', 'DM2-04', 'DM2-06', 'DM2-07', 'DM2-08',
  'DM2-09', 'DM2-10', 'DM2-11', 'DM2-12', 'DM2-13'
]);

function formatOrderDoc(data) {
  return {
    id: data.id,
    orderRef: data.orderRef || orderReference(data.id),
    date: data.date || data.timestamp || '',
    name: data.name || data.fullName || '',
    phone: data.phone || '',
    zone: data.zone || '',
    parish: data.parish || '',
    church: data.church || '',
    deliveryMethod: data.deliveryMethod || '',
    courier: data.courier || '',
    shippingAddress: data.shippingAddress || '',
    shippingNote: data.shippingNote || '',
    total: typeof data.total === 'string' ? data.total : ((data.totalAmountCents || 0) / 100).toFixed(2),
    totalAmountCents: Number.isInteger(data.totalAmountCents) ? data.totalAmountCents : Math.round(Number(data.total || 0) * 100),
    totalPieces: Number.isInteger(data.totalPieces) ? data.totalPieces : (Array.isArray(data.items) ? data.items.reduce((s, it) => s + Number(it.quantity || 0), 0) : 0),
    status: data.status || 'Baharu',
    handedToTreasurer: Boolean(data.handedToTreasurer) || INITIAL_TREASURER_SETTLED_IDS.has(String(data.id || '')),
    // Pastikan butang "Lihat resit" dipaparkan untuk resit Firebase Storage dan juga pautan Drive lama
    receiptUrl: data.receiptUrl || data.receiptStoragePath || '',
    receiptStoragePath: data.receiptStoragePath || '',
    receiptMimeType: data.receiptMimeType || '',
    orderChannel: data.orderChannel === 'FIZIKAL' ? 'FIZIKAL' : 'ONLINE',
    createdByAdminName: data.createdByAdminName || '',
    paymentMethod: data.paymentMethod || '',
    paymentReference: data.paymentReference || '',
    picNote: data.picNote || '',
    items: Array.isArray(data.items) ? data.items.map(item => ({
      type: item.type,
      collarType: item.collarType || (String(item.type || '').includes('Polo') ? 'POLO' : 'ROUND'),
      sleeveType: item.sleeveType || (String(item.type || '').includes('Lengan Panjang') ? 'LONG' : 'SHORT'),
      size: String(item.size),
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice || 0),
      subtotal: Number(item.subtotal || 0)
    })) : []
  };
}

function brandingFromSettings(settings) {
  return Object.fromEntries(
    ['title', 'brandName', 'brandTag', 'brandSubtitle', 'footerOrganization'].map(k => [k, settings[k]])
  );
}

export async function createAdminOfflineOrder(input) {
  const { email, profile } = await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const settings = await readCampaignSettings();
  const campaignId = settings.campaignId || '';
  const campKey = campaignKeyFor(campaignId);

  const fullName = requiredText(input?.fullName, 'nama pembeli', 150);
  const phoneRaw = String(input?.phone || '').trim();
  if (phoneRaw.length > 25) throw new Error('Nombor telefon terlalu panjang.');
  const zone = requiredText(input?.zone, 'zon tempahan', 80);
  const parish = zone === OUTSIDE_ZONE ? requiredText(input?.parish, 'nama paroki asal', 150) : '';
  const church = requiredText(input?.church, 'nama gereja atau chapel', 150);

  const deliveryMethod = typeof input?.deliveryMethod === 'string' && DELIVERY_METHODS.includes(input.deliveryMethod.trim())
    ? input.deliveryMethod.trim()
    : 'Chapel St. Dominic, Tambulion';
  const isPos = deliveryMethod === POS_DELIVERY_METHOD;
  const courier = isPos ? String(input?.courier || '').trim() : '';
  const shippingAddress = isPos ? String(input?.shippingAddress || '').trim() : '';
  const shippingNote = isPos ? String(input?.shippingNote || '').trim() : '';
  if (isPos) {
    if (!COURIER_OPTIONS.includes(courier)) {
      throw new Error('Sila pilih kurier (Pos Laju atau Box Express untuk di Sabah sahaja).');
    }
    if (shippingAddress.length < 5 || shippingAddress.length > 500) {
      throw new Error('Sila isi alamat penghantaran penuh (5 hingga 500 aksara).');
    }
    if (shippingNote.length > 300) {
      throw new Error('Sila hadkan nota penghantaran kepada 300 aksara.');
    }
  }

  const paymentMethod = ['CASH', 'TRANSFER'].includes(input?.paymentMethod) ? input.paymentMethod : 'CASH';
  const status = ['Baharu', 'Disahkan', 'Pending', 'Sudah Diambil'].includes(input?.status) ? input.status : 'Disahkan';
  const picNote = String(input?.picNote || '').trim().slice(0, 1000);

  if (!Array.isArray(input?.items) || input.items.length < 1 || input.items.length > 64) {
    throw new Error('Sila tambah sekurang-kurangnya satu helai baju.');
  }

  const sizes = { ADULT: VARIANT_DEFAULTS.adultSizes, KIDS: VARIANT_DEFAULTS.kidsSizes };
  const items = input.items.map(item => {
    const category = item?.category === 'KIDS' ? 'KIDS' : 'ADULT';
    const collarType = item?.collarType === 'ROUND' ? 'ROUND' : 'POLO';
    const sleeveType = item?.sleeveType === 'LONG' ? 'LONG' : 'SHORT';
    const size = String(item?.size || '').trim();
    const quantity = Number(item?.quantity || 0);
    if (!sizes[category].includes(size) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
      throw new Error('Saiz atau kuantiti baju tidak sah.');
    }
    const unitPrice = priceForItem(category, collarType, sleeveType, size, settings.prices, settings.variants?.largeSizes);
    const type = [
      category === 'ADULT' ? 'Dewasa' : 'Kanak-kanak',
      collarType === 'POLO' ? 'Polo' : 'Round Neck',
      sleeveType === 'LONG' ? 'Lengan Panjang' : 'Lengan Pendek'
    ].join(' · ');
    return { type, collarType, sleeveType, size, quantity, unitPrice, subtotal: unitPrice * quantity };
  });

  const counterRef = doc(db, 'counters', `orders_${campKey}`);
  const nextNumber = await runTransaction(db, async tx => {
    const snap = await tx.get(counterRef);
    const current = snap.exists() && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
    const next = current + 1;
    tx.set(counterRef, { lastNumber: next, updatedAt: serverTimestamp() });
    return next;
  });

  const prefix = appOptions.orderPrefix || 'DM2';
  const digits = appOptions.orderSerialDigits || 2;
  const orderId = `${prefix}-${String(nextNumber).padStart(digits, '0')}`;
  const timestamp = malaysiaTimestamp();
  const totalPieces = items.reduce((sum, it) => sum + it.quantity, 0);
  const totalAmountCents = items.reduce((sum, it) => sum + it.subtotal, 0);
  const totalDisplay = (totalAmountCents / 100).toFixed(2);
  const actorName = profile.username || profile.name || email;

  await setDoc(doc(db, 'orders', orderId), {
    id: orderId,
    orderRef: orderId,
    serialNumber: nextNumber,
    campaignId,
    requestToken: uuid(),
    date: timestamp,
    timestamp,
    name: fullName,
    fullName,
    phone: phoneRaw,
    zone,
    parish,
    church,
    deliveryMethod,
    courier,
    shippingAddress,
    shippingNote,
    orderChannel: 'FIZIKAL',
    createdByAdmin: email,
    createdByAdminName: actorName,
    total: totalDisplay,
    totalAmountCents,
    totalPieces,
    status,
    paymentMethod,
    paymentReference: '',
    receiptUrl: '',
    receiptStoragePath: '',
    receiptMimeType: '',
    picNote,
    items,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });

  const eventId = uuid();
  await setDoc(doc(db, 'audit_logs', eventId), {
    eventId,
    campaignId,
    time: timestamp,
    orderId,
    previous: '',
    next: status,
    action: 'Tempahan Fizikal',
    actor: email,
    actorName,
    undoId: '',
    detail: `Rekod jualan fizikal/kertas (${totalPieces} helai · RM${totalDisplay})`,
    createdAt: serverTimestamp()
  });

  return {
    id: orderId,
    orderRef: orderId,
    total: totalDisplay,
    totalPieces,
    status
  };
}

export async function markOrdersHandedToTreasurer(orderIds) {
  const { email, profile } = await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const uniqueIds = [...new Set(
    (Array.isArray(orderIds) ? orderIds : [])
      .map(id => String(id || '').trim())
      .filter(id => id.length >= 3 && id.length <= 64)
  )];
  if (!uniqueIds.length) {
    throw new Error('Tiada tempahan disahkan untuk diserahkan kepada Bendahari.');
  }
  const settings = await readCampaignSettings();
  await Promise.all(uniqueIds.map(id =>
    updateDoc(doc(db, 'orders', id), {
      handedToTreasurer: true,
      updatedAt: serverTimestamp()
    })
  ));
  const eventId = uuid();
  await setDoc(doc(db, 'audit_logs', eventId), {
    eventId,
    campaignId: settings.campaignId || '',
    time: malaysiaTimestamp(),
    orderId: uniqueIds[0],
    previous: '',
    next: 'Diserah Bendahari',
    action: 'Serah ke Bendahari',
    actor: email,
    actorName: profile.username || profile.name || email,
    undoId: '',
    detail: `Rekod serahan kutipan kepada Bendahari (${uniqueIds.length} tempahan)`,
    createdAt: serverTimestamp()
  });
  return { count: uniqueIds.length };
}

export async function listAdminOrders() {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const settings = await readCampaignSettings();
  const q = query(
    collection(db, 'orders'),
    where('campaignId', '==', settings.campaignId || ''),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  const orders = snap.docs.map(d => formatOrderDoc(d.data()));
  return {
    campaignId: settings.campaignId || '',
    pickup: settings.pickup || '',
    orders,
    statuses: ADMIN_STATUSES,
    sheetUrl: appOptions.legacySheetUrl || '',
    receiptFolderUrl: appOptions.legacyDriveUrl || '',
    branding: brandingFromSettings(settings)
  };
}

/**
 * Langgan perubahan tempahan secara masa nyata (Real-Time onSnapshot).
 * Mengembalikan fungsi unsubscribe().
 */
export async function subscribeAdminOrders(onUpdate, onError) {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const settings = await readCampaignSettings();
  const branding = brandingFromSettings(settings);
  const campaignId = settings.campaignId || '';
  const pickup = settings.pickup || '';
  const q = query(
    collection(db, 'orders'),
    where('campaignId', '==', campaignId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, snap => {
    const orders = snap.docs.map(d => formatOrderDoc(d.data()));
    onUpdate({
      campaignId,
      pickup,
      orders,
      statuses: ADMIN_STATUSES,
      sheetUrl: appOptions.legacySheetUrl || '',
      receiptFolderUrl: appOptions.legacyDriveUrl || '',
      branding,
      isRealtimeUpdate: true
    });
  }, onError);
}

export async function getAdminOrderReceipt(id) {
  await getCurrentAdminContext();
  const { db, storage } = ensureFirebase();
  const snap = await getDoc(doc(db, 'orders', id));
  if (!snap.exists()) throw new Error('Tempahan tidak ditemui.');
  const order = snap.data();

  // Jika resit disimpan di Firebase Storage, muat turun bait fail untuk pratonton
  if (order.receiptStoragePath) {
    const buf = await getBytes(ref(storage, order.receiptStoragePath), RECEIPT_LIMIT);
    const bytes = new Uint8Array(buf);
    const mimeType = order.receiptMimeType || (order.receiptStoragePath.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
    const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
    const buyerSlug = receiptSlugForBuyer(order.name || order.fullName || '');
    const downloadName = buyerSlug ? `Resit_${buyerSlug}_${orderReference(id)}.${ext}` : `${orderReference(id)}.${ext}`;
    return {
      mimeType,
      base64: uint8ArrayToBase64(bytes),
      name: downloadName
    };
  }

  // Jika resit ialah pautan Google Drive lama daripada migrasi
  if (order.receiptUrl) {
    return {
      externalUrl: order.receiptUrl,
      name: orderReference(id)
    };
  }

  throw new Error('Resit tidak ditemui.');
}

// ============================================================================
// Panel Admin: Kemas Kini Status, Buat Asal & Nota PIC (Transaksi + Audit)
// ============================================================================

export async function updateAdminOrderStatus(id, expectedStatus, nextStatus) {
  const { email, profile } = await getCurrentAdminContext();
  if (!ADMIN_STATUSES.includes(nextStatus)) throw new Error('Status tidak sah.');
  const { db } = ensureFirebase();
  const orderRef = doc(db, 'orders', id);
  const settings = await readCampaignSettings();
  const actorName = profile.username || profile.name || email;

  return runTransaction(db, async tx => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new Error('Tempahan tidak ditemui.');
    const current = snap.data().status || 'Baharu';
    if (current === nextStatus) return current;
    if (current !== expectedStatus) {
      throw new Error('Status sudah berubah. Muat semula senarai dan cuba lagi.');
    }
    const eventId = uuid();
    const time = malaysiaTimestamp();
    tx.update(orderRef, { status: nextStatus, updatedAt: serverTimestamp() });
    tx.set(doc(db, 'audit_logs', eventId), {
      eventId,
      campaignId: settings.campaignId || '',
      time,
      orderId: id,
      previous: current,
      next: nextStatus,
      action: 'Kemas kini status',
      actor: email,
      actorName,
      undoId: '',
      detail: '',
      createdAt: serverTimestamp()
    });
    return nextStatus;
  });
}

export async function undoAdminOrderStatus(id, eventId) {
  const { email, profile } = await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const orderRef = doc(db, 'orders', id);
  const auditRef = doc(db, 'audit_logs', eventId);
  const settings = await readCampaignSettings();
  const actorName = profile.username || profile.name || email;

  return runTransaction(db, async tx => {
    const [orderSnap, auditSnap] = await Promise.all([tx.get(orderRef), tx.get(auditRef)]);
    if (!orderSnap.exists()) throw new Error('Tempahan tidak ditemui.');
    if (!auditSnap.exists()) throw new Error('Rekod audit tidak ditemui.');
    const event = auditSnap.data();
    const current = orderSnap.data().status;
    if (event.orderId !== id || event.action !== 'Kemas kini status' || event.next !== current) {
      throw new Error('Status sudah berubah. Muat semula sejarah sebelum cuba lagi.');
    }
    const newEventId = uuid();
    const time = malaysiaTimestamp();
    tx.update(orderRef, { status: event.previous, updatedAt: serverTimestamp() });
    tx.set(doc(db, 'audit_logs', newEventId), {
      eventId: newEventId,
      campaignId: settings.campaignId || '',
      time,
      orderId: id,
      previous: current,
      next: event.previous,
      action: 'Buat asal',
      actor: email,
      actorName,
      undoId: eventId,
      detail: '',
      createdAt: serverTimestamp()
    });
    return event.previous;
  });
}

export async function saveAdminOrderNote(id, expectedNote, text) {
  const { email, profile } = await getCurrentAdminContext();
  const note = requiredText(text, 'nota PIC', 450);
  const { db } = ensureFirebase();
  const orderRef = doc(db, 'orders', id);
  const settings = await readCampaignSettings();
  const actorName = profile.username || profile.name || email;

  return runTransaction(db, async tx => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new Error('Tempahan tidak ditemui.');
    const currentNote = snap.data().picNote || '';
    if (currentNote === note) return note;
    if (currentNote !== expectedNote) {
      throw new Error('Nota PIC sudah berubah. Segerak semula tempahan.');
    }
    const eventId = uuid();
    const time = malaysiaTimestamp();
    tx.update(orderRef, { picNote: note, updatedAt: serverTimestamp() });
    tx.set(doc(db, 'audit_logs', eventId), {
      eventId,
      campaignId: settings.campaignId || '',
      time,
      orderId: id,
      previous: '',
      next: '',
      action: 'Nota PIC',
      actor: email,
      actorName,
      undoId: '',
      detail: note,
      createdAt: serverTimestamp()
    });
    return note;
  });
}

export async function listAdminAudit() {
  const { profile } = await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const settings = await readCampaignSettings();
  const auditPromise = getDocs(query(
    collection(db, 'audit_logs'),
    where('campaignId', '==', settings.campaignId || ''),
    orderBy('createdAt', 'desc'),
    limit(100)
  ));
  // Hanya Admin Utama mempunyai kebenaran menyenaraikan koleksi admins dalam firestore.rules;
  // Staf biasa menggunakan medan actorName yang disimpan pada setiap rekod audit.
  const adminsPromise = profile.isPrimary
    ? getDocs(collection(db, 'admins')).catch(() => null)
    : Promise.resolve(null);
  const [auditSnap, adminsSnap] = await Promise.all([auditPromise, adminsPromise]);

  const users = new Map();
  if (adminsSnap) {
    adminsSnap.forEach(d => {
      const a = d.data();
      users.set(d.id.toLowerCase(), a.username || a.name || '');
    });
  }

  const seen = new Set();
  return auditSnap.docs.map(d => {
    const ev = d.data();
    const canUndo = !seen.has(ev.orderId) && ev.action === 'Kemas kini status';
    if (ev.action === 'Kemas kini status' || ev.action === 'Buat asal') seen.add(ev.orderId);
    return {
      eventId: ev.eventId || d.id,
      time: ev.time || '',
      orderId: ev.orderId || '',
      previous: ev.previous || '',
      next: ev.next || '',
      action: ev.action || '',
      actor: ev.actor || '',
      detail: ev.detail || '',
      orderRef: orderReference(ev.orderId || ''),
      auditRef: auditReference(ev.eventId || d.id),
      actorName: ev.actorName || users.get((ev.actor || '').trim().toLowerCase()) || '',
      canUndo
    };
  });
}

// ============================================================================
// Panel Admin: Pesanan Pembekal / Kilang
// ============================================================================

async function readSupplierDetails(campaignId) {
  const { db } = ensureFirebase();
  const defaults = Object.fromEntries(SUPPLIER_FIELDS.map(k => [k, '']));
  const snap = await getDoc(doc(db, 'supplier_details', campaignKeyFor(campaignId)));
  return { ...defaults, revision: campaignId || '', ...(snap.exists() ? snap.data() : {}) };
}

export async function saveSupplierDetails(input) {
  await getCurrentAdminContext();
  if (!input || typeof input.revision !== 'string' || !validCampaignDate(input.due)) {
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
    const val = details[field];
    if (val && (!/^\d{1,6}(?:\.\d{1,2})?$/.test(val) || Number(val) > max)) {
      throw new Error('Semak kos sehelai dan peratus deposit pembekal.');
    }
  }

  const { db } = ensureFirebase();
  const settings = await readCampaignSettings();
  const refDoc = doc(db, 'supplier_details', campaignKeyFor(settings.campaignId));
  return runTransaction(db, async tx => {
    const snap = await tx.get(refDoc);
    const current = {
      ...Object.fromEntries(SUPPLIER_FIELDS.map(k => [k, ''])),
      revision: settings.campaignId || '',
      ...(snap.exists() ? snap.data() : {})
    };
    if (current.revision !== input.revision) {
      throw new Error('Butiran sudah berubah. Muat semula ringkasan dan cuba lagi.');
    }
    if (details.unitCost === undefined) details.unitCost = current.unitCost;
    if (details.depositRate === undefined) details.depositRate = current.depositRate;
    details.revision = uuid();
    tx.set(refDoc, { ...details, updatedAt: serverTimestamp() });
    return details;
  });
}

export async function listSupplierSummary() {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const settings = await readCampaignSettings();
  const [ordersSnap, details] = await Promise.all([
    getDocs(query(collection(db, 'orders'), where('campaignId', '==', settings.campaignId || ''))),
    readSupplierDetails(settings.campaignId)
  ]);

  const sizes = [...VARIANT_DEFAULTS.kidsSizes, ...LEGACY_KIDS_SIZES, ...VARIANT_DEFAULTS.adultSizes];
  const variants = new Map();
  let pieces = 0;
  let orderCount = 0;

  ordersSnap.forEach(d => {
    const order = d.data();
    if (!['Disahkan', 'Sudah Diambil'].includes(order.status)) return;
    if (/^UJIAN\b/i.test((order.name || order.fullName || '').trim())) return;
    orderCount++;
    for (const item of order.items || []) {
      const size = String(item.size).trim();
      const qty = Number(item.quantity);
      if (!item.type || !sizes.includes(size) || !Number.isSafeInteger(qty) || qty < 1) continue;
      const key = JSON.stringify([item.type, size]);
      const entry = variants.get(key) || { type: item.type, size, quantity: 0 };
      entry.quantity += qty;
      variants.set(key, entry);
      pieces += qty;
    }
  });

  const rows = [...variants.values()].sort(
    (a, b) => a.type.localeCompare(b.type) || sizes.indexOf(a.size) - sizes.indexOf(b.size)
  );
  return { rows, pieces, orders: orderCount, details };
}

// ============================================================================
// Panel Admin: Tetapan Kempen, Bayaran, Mockup & Akses Pentadbir
// ============================================================================

export async function setOrderAvailability(expectedOpen, open) {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const refDoc = doc(db, 'settings', 'public_campaign');
  return runTransaction(db, async tx => {
    const snap = await tx.get(refDoc);
    const current = snap.exists() && typeof snap.data().open === 'boolean' ? snap.data().open : true;
    if (current === open) return current;
    if (current !== expectedOpen) throw new Error('Tetapan sudah berubah. Muat semula dan cuba lagi.');
    tx.set(refDoc, { open, revision: uuid(), updatedAt: serverTimestamp() }, { merge: true });
    return open;
  });
}

async function readMasterSecurity(db, securityFallback = {}) {
  const snap = await getDoc(doc(db, 'admin_security', 'master'));
  if (snap.exists()) return snap.data();
  // Sokongan sandaran sementara jika migrasi lama masih menyimpan masterPin dalam config
  if (securityFallback.masterPinHash) {
    return {
      masterPinSalt: securityFallback.masterPinSalt || '',
      masterPinHash: securityFallback.masterPinHash || '',
      attempts: null
    };
  }
  return {};
}

async function buildAdminAccessView(email, profile, security) {
  if (!profile.isPrimary) return { editable: false };
  const { db } = ensureFirebase();
  const [snap, master] = await Promise.all([
    getDocs(collection(db, 'admins')),
    readMasterSecurity(db, security)
  ]);
  const staff = [];
  snap.forEach(d => {
    const r = d.data();
    if (d.id === email || r.isPrimary) return;
    staff.push({
      email: d.id,
      name: r.name || d.id,
      username: r.username || '',
      role: r.role || 'Pentadbir',
      active: Boolean(r.active),
      date: r.date || '',
      pinState: r.temporary ? 'Sementara' : (r.pinHash || security.sharedPinHash) ? 'Aktif' : 'Belum ditetapkan'
    });
  });
  return {
    editable: true,
    sharedPinEnabled: false,
    managementPinConfigured: false,
    managementUnlocked: true,
    revision: security.directoryRevision || '',
    primary: {
      email,
      username: profile.username || 'Titus',
      name: profile.name || 'Titus',
      role: profile.role || 'Admin Utama',
      phone: profile.phone || ''
    },
    staff
  };
}

export async function unlockAdminManagement(pin) {
  const { db } = ensureFirebase();
  const { email, profile, security } = await getCurrentAdminContext();
  if (!profile.isPrimary) throw new Error('Log masuk semula sebagai admin utama.');
  const master = await readMasterSecurity(db, security);
  if (!master.masterPinHash) throw new Error('Tetapkan PIN Induk dahulu.');
  const masterRef = doc(db, 'admin_security', 'master');
  await verifyPinWithLockout(db, masterRef, master.attempts, master.masterPinSalt, master.masterPinHash, pin);
  writeLocalSession(MASTER_SESSION_KEY, { email, token: `${email}:${master.masterPinHash}` });
  return buildAdminAccessView(email, profile, security);
}

export async function getAdminCampaign(section) {
  const { email, profile, security } = await getCurrentAdminContext();
  if (section === 'access') return buildAdminAccessView(email, profile, security);
  if (section === 'payment') {
    const payment = await readPaymentSettings();
    return { ...payment, editable: true };
  }
  const settings = await readCampaignSettings();
  return {
    ...settings,
    ...campaignAvailability(settings),
    isPrimaryAdmin: Boolean(profile.isPrimary),
    productEditable: true,
    driveFolders: {
      root: appOptions.legacyDriveUrl || '',
      receipts: appOptions.legacyDriveUrl || '',
      mockups: ''
    }
  };
}

async function savePaymentSettingsInternal(input) {
  const { db, storage } = ensureFirebase();
  const name = requiredText(input.name, 'nama bank', 100);
  const holder = requiredText(input.holder, 'nama pemegang akaun', 150);
  const account = requiredText(input.account, 'nombor akaun', 40);
  if (!/^[0-9 -]+$/.test(account) || !/^\d{6,25}$/.test(account.replace(/[ -]/g, ''))) {
    throw new Error('Sila semak nombor akaun. Gunakan digit, ruang atau sengkang.');
  }
  const current = await readPaymentSettings();
  if (current.revision !== (input.revision || '')) {
    throw new Error('Tetapan bayaran sudah berubah. Muat semula sebelum menyimpan.');
  }
  let qrImage = current.qrImage || '';
  if (input.qr?.base64) {
    const bytes = base64ToUint8Array(input.qr.base64);
    const ext = input.qr.mimeType === 'image/png' ? 'png' : 'jpg';
    const qrRef = ref(storage, `payment/qr.${ext}`);
    await uploadBytes(qrRef, new Blob([bytes], { type: input.qr.mimeType }), { contentType: input.qr.mimeType });
    qrImage = await getDownloadURL(qrRef);
  } else if (/^data:(image\/(?:jpeg|png));base64,(.+)$/i.test(qrImage)) {
    // Naik taraf automatik QR base64 lama (migrasi Sheets) ke Firebase Storage supaya saiz dokumen Firestore kecil
    const match = /^data:(image\/(?:jpeg|png));base64,(.+)$/i.exec(qrImage);
    const mime = match[1].toLowerCase();
    const bytes = base64ToUint8Array(match[2]);
    const ext = mime === 'image/png' ? 'png' : 'jpg';
    const qrRef = ref(storage, `payment/qr.${ext}`);
    await uploadBytes(qrRef, new Blob([bytes], { type: mime }), { contentType: mime });
    qrImage = await getDownloadURL(qrRef);
  }
  const next = { name, holder, account, qrImage, qrCrop: false, revision: uuid(), updatedAt: serverTimestamp() };
  await setDoc(doc(db, 'settings', 'payment'), next, { merge: true });
  return { ...next, editable: true };
}

async function pinMatchesHash(pin, salt, hash) {
  if (!pin || !salt || !hash) return false;
  return (await sha256Base64(salt + pin)) === hash;
}

async function saveAdminAccessInternal(input, email, profile, security) {
  if (!profile.isPrimary) throw new Error('Hanya admin utama boleh mengurus pentadbir.');
  if (!input || typeof input.revision !== 'string' || (security.directoryRevision || '') !== input.revision) {
    throw new Error('Tetapan akses sudah berubah. Muat semula dahulu.');
  }
  const { db } = ensureFirebase();
  const action = input.action;
  const secRef = doc(db, 'admin_security', 'config');

  const allAdminsSnap = await getDocs(collection(db, 'admins'));
  const allAdmins = allAdminsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const nextSecurity = {
    sharedPinSalt: security.sharedPinSalt || '',
    sharedPinHash: security.sharedPinHash || '',
    directoryRevision: uuid(),
    updatedAt: serverTimestamp()
  };

  if (action === 'profile') {
    const username = requiredText(input.username, 'nama pengguna', 40).replace(/^@/, '');
    if (allAdmins.some(a => a.id !== email && String(a.username || '').toLowerCase() === username.toLowerCase())) {
      throw new Error('Nama pengguna sudah digunakan.');
    }
    await updateDoc(doc(db, 'admins', email), {
      username,
      name: requiredText(input.name, 'nama penuh', 90),
      role: requiredText(input.role, 'jawatan', 90),
      phone: String(input.phone || '').trim(),
      updatedAt: serverTimestamp()
    });
  } else {
    const targetEmail = requiredText(input.email, 'e-mel Google', 160).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail) || targetEmail === email) {
      throw new Error('Sila masukkan e-mel staf yang sah.');
    }
    const targetRef = doc(db, 'admins', targetEmail);

    if (action === 'add') {
      if (allAdmins.some(a => a.id === targetEmail)) throw new Error('E-mel sudah didaftarkan.');
      const username = requiredText(input.username, 'nama pengguna', 40).replace(/^@/, '');
      if (allAdmins.some(a => String(a.username || '').toLowerCase() === username.toLowerCase())) {
        throw new Error('Nama pengguna sudah digunakan.');
      }
      const staffData = {
        email: targetEmail,
        username,
        name: requiredText(input.name, 'nama petugas', 90),
        role: requiredText(input.role, 'peranan petugas', 90),
        active: true,
        isPrimary: false,
        temporary: false,
        date: malaysiaDate(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      await setDoc(targetRef, staffData);
    } else if (action === 'remove') {
      await deleteDoc(targetRef);
    } else if (action === 'suspend' || action === 'activate') {
      await updateDoc(targetRef, {
        active: action === 'activate',
        sessionEpoch: uuid(),
        updatedAt: serverTimestamp()
      });
    } else if (action === 'useSharedPin') {
      if (!security.sharedPinHash) throw new Error('PIN lalai belum ditetapkan.');
      await updateDoc(targetRef, {
        pinSalt: '', pinHash: '', temporary: false, attempts: null,
        sessionEpoch: uuid(), updatedAt: serverTimestamp()
      });
    } else if (action === 'resetPin') {
      if (!/^\d{4}$/.test(input.pin || '')) throw new Error('Masukkan PIN empat digit.');
      if (await pinMatchesHash(input.pin, master.masterPinSalt, master.masterPinHash)) {
        throw new Error('PIN petugas mesti berbeza daripada PIN Induk.');
      }
      const pinSalt = uuid();
      const pinHash = await sha256Base64(pinSalt + input.pin);
      await updateDoc(targetRef, { pinSalt, pinHash, temporary: true, attempts: null, updatedAt: serverTimestamp() });
    } else if (action === 'edit') {
      const nextEmail = requiredText(input.newEmail, 'e-mel Google', 160).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail) || nextEmail === email) {
        throw new Error('Sila semak e-mel Google.');
      }
      const otherAdmins = allAdmins.filter(a => a.id !== targetEmail);
      if (otherAdmins.some(a => a.id === nextEmail)) throw new Error('E-mel sudah didaftarkan.');
      const username = requiredText(input.username, 'nama pengguna', 40).replace(/^@/, '');
      if (otherAdmins.some(a => String(a.username || '').toLowerCase() === username.toLowerCase())) {
        throw new Error('Nama pengguna sudah digunakan.');
      }
      const snap = await getDoc(targetRef);
      const existing = snap.exists() ? snap.data() : {};
      const updated = {
        ...existing,
        email: nextEmail,
        username,
        name: requiredText(input.name, 'nama petugas', 90),
        role: requiredText(input.role, 'peranan petugas', 90),
        sessionEpoch: uuid(),
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, 'admins', nextEmail), updated);
      if (nextEmail !== targetEmail) await deleteDoc(targetRef);
    } else {
      throw new Error('Tindakan akses tidak sah.');
    }
  }

  await setDoc(secRef, nextSecurity);
  adminContextCache = null;
  const freshProfile = (await getDoc(doc(db, 'admins', email))).data();
  return buildAdminAccessView(email, freshProfile, nextSecurity);
}

function validateCampaignContacts(contacts) {
  if (!Array.isArray(contacts) || contacts.length > 8) {
    throw new Error('Simpan maksimum 8 orang PIC.');
  }
  return contacts.map(contact => {
    const name = requiredText(contact?.name, 'nama PIC', 90);
    const role = requiredText(contact?.role, 'peranan PIC', 90);
    const value = requiredText(contact?.phone, 'nombor WhatsApp PIC', 25);
    let digits = value.replace(/[\s()-]/g, '');
    if (digits.startsWith('0')) digits = '+60' + digits.slice(1);
    else if (!digits.startsWith('+')) digits = '+' + digits;
    if (!/^\+\d{8,15}$/.test(digits)) throw new Error('Sila semak nombor WhatsApp PIC.');
    return { name, role, phone: digits };
  });
}

function validateCampaignPrices(prices) {
  if (!prices || typeof prices !== 'object') throw new Error('Semak tetapan harga baju.');
  const result = {};
  for (const key of Object.keys(PRICE_DEFAULTS)) {
    const val = key === 'large' && prices.large === undefined ? 0 : Number(prices[key]);
    if (!Number.isSafeInteger(val) || val < 0 || val > 100000) {
      throw new Error('Harga baju mesti dalam julat RM0 hingga RM1,000.');
    }
    result[key] = val;
  }
  const surcharges = {};
  if (prices.sizeSurcharges && typeof prices.sizeSurcharges === 'object') {
    for (const sz of VARIANT_DEFAULTS.adultSizes) {
      if (prices.sizeSurcharges[sz] === undefined) continue;
      const val = Number(prices.sizeSurcharges[sz]);
      if (!Number.isSafeInteger(val) || val < 0 || val > 100000) {
        throw new Error(`Caj tambahan saiz ${sz} mesti antara RM0 hingga RM1,000.`);
      }
      if (val > 0) surcharges[sz] = val;
    }
  }
  result.sizeSurcharges = surcharges;
  return result;
}

function validateCampaignVariants(variants) {
  if (!variants || typeof variants !== 'object') throw new Error('Semak pilihan varian baju.');
  const filter = (list, allowed) => Array.isArray(list) ? allowed.filter(v => list.includes(v)) : [];
  const next = {
    categories: filter(variants.categories, VARIANT_DEFAULTS.categories),
    collars: filter(variants.collars, VARIANT_DEFAULTS.collars),
    sleeves: filter(variants.sleeves, VARIANT_DEFAULTS.sleeves),
    adultSizes: filter(variants.adultSizes, VARIANT_DEFAULTS.adultSizes),
    kidsSizes: filter(variants.kidsSizes, VARIANT_DEFAULTS.kidsSizes),
    largeSizes: variants.largeSizes === undefined
      ? [...VARIANT_DEFAULTS.largeSizes]
      : filter(variants.largeSizes, VARIANT_DEFAULTS.adultSizes)
  };
  if (!next.categories.length || !next.collars.length || !next.sleeves.length ||
      (next.categories.includes('ADULT') && !next.adultSizes.length) ||
      (next.categories.includes('KIDS') && !next.kidsSizes.length)) {
    throw new Error('Aktifkan sekurang-kurangnya satu kategori, kolar, lengan dan saiz.');
  }
  return next;
}

async function deleteStoragePathIfAny(storage, storagePath) {
  if (!storagePath) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Abaikan jika fail sudah tiada di Firebase Storage
  }
}

export async function saveAdminCampaign(input) {
  const { email, profile, security } = await getCurrentAdminContext();
  if (input?.adminAccess) return saveAdminAccessInternal(input.adminAccess, email, profile, security);
  if (input?.paymentSettings && input.open === undefined) {
    return savePaymentSettingsInternal(input.paymentSettings);
  }

  if (!input || typeof input.open !== 'boolean' || typeof input.revision !== 'string' ||
      !validCampaignDate(input.start) || !validCampaignDate(input.end) ||
      (input.start && input.end && input.start > input.end)) {
    throw new Error('Semak tarikh mula dan tutup tempahan.');
  }

  const { db, storage } = ensureFirebase();
  const current = await readCampaignSettings();
  if ((current.revision || '') !== input.revision) {
    throw new Error('Tetapan sudah berubah. Muat semula halaman dan cuba lagi.');
  }

  const productEditable = true;
  const next = {
    ...current,
    title: requiredText(input.title, 'tajuk kempen', 120),
    pickup: requiredText(input.pickup, 'lokasi pengambilan', 180),
    start: input.start,
    end: input.end,
    closedMessage: requiredText(input.closedMessage, 'mesej penutupan', 450),
    open: input.open,
    revision: uuid()
  };

  for (const [key, field] of Object.entries(CAMPAIGN_BRANDING)) {
    if (input[key] === undefined) continue;
    const text = String(input[key]).trim();
    if (text.length > field.max) throw new Error('Semak panjang teks penjenamaan borang.');
    if (field.kind && text !== (current[key] || '') && !productEditable) {
      throw new Error('Hanya admin utama boleh mengubah mockup dan carta saiz.');
    }
    if (field.kind === 'url' && text && !/^https:\/\/[^\s]+$/i.test(text)) {
      throw new Error('Gunakan pautan HTTPS yang sah untuk imej dan PDF.');
    }
    if (field.kind === 'toggle' && text !== '' && text !== 'on') {
      throw new Error('Pilihan paparan tidak sah.');
    }
    if (field.kind === 'measurement' && !text) {
      throw new Error('Lengkapkan semua ukuran dalam carta saiz.');
    }
    next[key] = text;
  }

  if (input.zoneChurches !== undefined) {
    const normalizedZones = {};
    const entries = Array.isArray(input.zoneChurches)
      ? input.zoneChurches
      : (input.zoneChurches && typeof input.zoneChurches === 'object' ? Object.entries(input.zoneChurches) : []);
    for (const pair of entries) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const zName = String(pair[0] || '').trim().replace(/\s+/g, ' ');
      if (!zName) continue;
      const list = Array.isArray(pair[1])
        ? pair[1].map(c => String(c || '').trim()).filter(Boolean)
        : [];
      normalizedZones[zName] = list;
    }
    next.zoneChurches = normalizedZones;
  }
  if (Array.isArray(input.newChurches) && input.newChurches.length) {
    const merged = Object.fromEntries(Object.entries(next.zoneChurches || {}).map(([z, c]) => [z, Array.isArray(c) ? [...c] : []]));
    for (const add of input.newChurches) {
      if (merged[add.zone] && add.name?.trim()) merged[add.zone].push(add.name.trim());
    }
    next.zoneChurches = merged;
  }
  if (input.contacts !== undefined) next.contacts = validateCampaignContacts(input.contacts);
  if (input.prices !== undefined) next.prices = validateCampaignPrices(input.prices);
  if (input.variants !== undefined) next.variants = validateCampaignVariants(input.variants);
  if (input.sizeChart !== undefined) next.sizeChart = mergeSizeChart(input.sizeChart);
  next.sizeChartVersion = 'r2_v1';

  // Muat naik & bersihkan gambar mockup di Firebase Storage
  next.mockupFiles = { ...(current.mockupFiles || {}) };
  next.mockupStoragePaths = { ...(current.mockupStoragePaths || {}) };
  const pathsToDelete = [];

  if (input.mockupChanges && typeof input.mockupChanges === 'object') {
    if (!productEditable) throw new Error('Hanya admin utama boleh mengurus gambar mockup.');
    const campKey = campaignKeyFor(current.campaignId);
    const uploadTasks = [];
    for (const [slot, image] of Object.entries(input.mockupChanges)) {
      if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot)) continue;
      const prevPath = next.mockupStoragePaths[slot] || '';
      if (image === null) {
        if (prevPath) pathsToDelete.push(prevPath);
        else {
          pathsToDelete.push(`mockups/${campKey}/${slot}.jpg`, `mockups/${campKey}/${slot}.png`);
        }
        delete next.mockupFiles[slot];
        delete next.mockupStoragePaths[slot];
        next['mockup_' + slot] = '';
      } else if (image?.base64) {
        const bytes = base64ToUint8Array(image.base64);
        if (bytes.length > MOCKUP_LIMIT) throw new Error('Gambar mockup melebihi 2 MB.');
        const ext = image.mimeType === 'image/png' ? 'png' : 'jpg';
        const newPath = `mockups/${campKey}/${slot}.${ext}`;
        uploadTasks.push((async () => {
          const mRef = ref(storage, newPath);
          await uploadBytes(mRef, new Blob([bytes], { type: image.mimeType }), { contentType: image.mimeType });
          const url = await getDownloadURL(mRef);
          if (prevPath && prevPath !== newPath) pathsToDelete.push(prevPath);
          next.mockupFiles[slot] = url;
          next.mockupStoragePaths[slot] = newPath;
          next['mockup_' + slot] = url;
        })());
      }
    }
    if (uploadTasks.length) await Promise.all(uploadTasks);
  }

  await setDoc(doc(db, 'settings', 'public_campaign'), { ...next, updatedAt: serverTimestamp() });
  campaignSettingsCache = { data: next, expiresAt: Date.now() + 15 * 1000 };
  if (pathsToDelete.length) {
    // Padam fail lama di Storage secara latar belakang supaya UI tidak tersekat
    Promise.all(pathsToDelete.map(p => deleteStoragePathIfAny(storage, p))).catch(() => {});
  }

  const output = {
    ...next,
    ...campaignAvailability(next),
    isPrimaryAdmin: Boolean(profile.isPrimary),
    productEditable,
    driveFolders: { root: appOptions.legacyDriveUrl || '', receipts: appOptions.legacyDriveUrl || '', mockups: '' }
  };
  if (input.paymentSettings) {
    output.paymentSettings = await savePaymentSettingsInternal(input.paymentSettings);
  }
  return output;
}

export async function removeCampaignMockup(slot, revision) {
  if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot)) {
    throw new Error('Slot gambar mockup tidak sah.');
  }
  const { db, storage } = ensureFirebase();
  const [, current] = await Promise.all([
    getCurrentAdminContext(),
    readCampaignSettings()
  ]);
  if (typeof revision === 'string' && revision && (current.revision || '') !== revision) {
    throw new Error('Tetapan sudah berubah. Muat semula halaman dan cuba lagi.');
  }

  const campKey = campaignKeyFor(current.campaignId);
  const nextFiles = { ...(current.mockupFiles || {}) };
  const nextPaths = { ...(current.mockupStoragePaths || {}) };
  const prevPath = nextPaths[slot] || '';
  const pathsToDelete = prevPath
    ? [prevPath]
    : [`mockups/${campKey}/${slot}.jpg`, `mockups/${campKey}/${slot}.png`];

  delete nextFiles[slot];
  delete nextPaths[slot];
  const nextRevision = uuid();

  const updatedDoc = {
    ...current,
    ['mockup_' + slot]: '',
    mockupFiles: nextFiles,
    mockupStoragePaths: nextPaths,
    revision: nextRevision
  };
  await setDoc(doc(db, 'settings', 'public_campaign'), {
    ...updatedDoc,
    updatedAt: serverTimestamp()
  });
  campaignSettingsCache = { data: updatedDoc, expiresAt: Date.now() + 15 * 1000 };

  // Padam fail di Firebase Storage secara latar belakang (tidak menyekat respons UI)
  Promise.all(pathsToDelete.map(p => deleteStoragePathIfAny(storage, p))).catch(() => {});

  return { revision: nextRevision, mockupFiles: nextFiles, cleanupPending: false };
}

export async function listCampaignTabs() {
  const { profile } = await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const [settings, campsSnap] = await Promise.all([
    readCampaignSettings(),
    getDocs(collection(db, 'campaigns'))
  ]);
  const history = [];
  campsSnap.forEach(d => {
    const c = d.data();
    if (d.id !== campaignKeyFor(settings.campaignId)) {
      history.push({ title: c.title || d.id, orders: '', items: '', audit: '' });
    }
  });
  return {
    active: settings.title,
    orders: appOptions.legacySheetUrl || '',
    history,
    canCreate: true
  };
}

export async function createShirtCampaign(title, revision) {
  await getCurrentAdminContext();
  const cleanTitle = requiredText(title, 'nama kempen baju', 80);
  const { db } = ensureFirebase();
  const current = await readCampaignSettings();
  if ((current.revision || '') !== revision) {
    throw new Error('Kempen sudah berubah. Muat semula halaman dan cuba lagi.');
  }
  const newCampaignId = uuid().replace(/-/g, '').slice(0, 12);
  const prevKey = campaignKeyFor(current.campaignId);
  await setDoc(doc(db, 'campaigns', prevKey), {
    ...current,
    archivedAt: serverTimestamp()
  }, { merge: true });

  const next = {
    ...current,
    title: cleanTitle,
    campaignId: newCampaignId,
    revision: uuid(),
    start: '',
    end: '',
    open: false,
    closedMessage: 'Tempahan belum dibuka.',
    heroTitle: '',
    mockupFiles: {},
    mockupStoragePaths: {},
    chartPdf: '',
    chartVisible: '',
    shirtFabric: ''
  };
  await setDoc(doc(db, 'settings', 'public_campaign'), { ...next, updatedAt: serverTimestamp() });
  await setDoc(doc(db, 'counters', `orders_${newCampaignId}`), { lastNumber: 0, updatedAt: serverTimestamp() });
  campaignSettingsCache = null;
  return { title: cleanTitle };
}

export async function setupProjectDrive() {
  await getCurrentAdminContext();
  return {
    root: appOptions.legacyDriveUrl || '',
    receipts: appOptions.legacyDriveUrl || '',
    mockups: ''
  };
}

export async function getAdminPanelUrl(action) {
  if (action === 'logout') return logoutAdmin();
  return resolveAppUrl(appOptions.adminUrl);
}

export function getBuyerPageUrl() {
  return resolveAppUrl(appOptions.buyerUrl);
}

export async function getAdminLoginEntry(identifier) {
  if (identifier !== undefined) return { valid: true };
  return { url: resolveAppUrl(appOptions.adminUrl), pinRequired: false };
}

export async function unlockAdminPinFromPopup(identifier, pin) {
  return unlockAdminPin(pin, identifier);
}

// ============================================================================
// Fasa 4 & 6: Konfigurasi Cerminan Google Sheets & Modul (Thermal, PDF QR, WA)
// ============================================================================

export const MODULES_DEFAULTS = Object.freeze({
  thermalWidth: 58,
  thermalAutoCut: true,
  thermalHeaderNote: 'Paroki Divine Mercy Kota Belud',
  thermalFooterNote: 'Terima kasih atas sokongan anda. Simpan slip ini untuk tuntutan baju.',
  waTemplateBaharu: 'Shalom {nama}, tempahan baju {kempen} ({id}) sebanyak {helai} helai (RM {jumlah}) telah diterima dan sedang disemak oleh urusetia. Terima kasih!',
  waTemplatePending: 'Shalom {nama}, tempahan baju {kempen} ({id}) berstatus Pending. Sila lengkapkan bayaran/resit atau hubungi urusetia untuk pengesahan.',
  waTemplateDisahkan: 'Shalom {nama}, tempahan baju {kempen} ({id}) sebanyak {helai} helai (RM {jumlah}) telah DISAHKAN! Lokasi pengambilan: {lokasi}. Terima kasih!',
  waTemplateDitolak: 'Shalom {nama}, maaf tempahan {kempen} ({id}) tidak dapat disahkan buat masa ini. Sila hubungi urusetia untuk semakan lanjut.',
  waWebhookUrl: '',
  waWebhookToken: ''
});

export async function getModulesConfig() {
  const { db } = ensureFirebase();
  try {
    const snap = await getDoc(doc(db, 'settings', 'modules'));
    return { ...MODULES_DEFAULTS, ...(snap.exists() ? snap.data() : {}) };
  } catch {
    return { ...MODULES_DEFAULTS };
  }
}

export async function saveModulesConfig(input) {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const clean = {
    thermalWidth: Number(input.thermalWidth) === 80 ? 80 : 58,
    thermalAutoCut: Boolean(input.thermalAutoCut),
    thermalHeaderNote: String(input.thermalHeaderNote || '').trim().slice(0, 140),
    thermalFooterNote: String(input.thermalFooterNote || '').trim().slice(0, 220),
    waTemplateBaharu: String(input.waTemplateBaharu || MODULES_DEFAULTS.waTemplateBaharu).trim().slice(0, 500),
    waTemplatePending: String(input.waTemplatePending || MODULES_DEFAULTS.waTemplatePending).trim().slice(0, 500),
    waTemplateDisahkan: String(input.waTemplateDisahkan || MODULES_DEFAULTS.waTemplateDisahkan).trim().slice(0, 500),
    waTemplateDitolak: String(input.waTemplateDitolak || MODULES_DEFAULTS.waTemplateDitolak).trim().slice(0, 500),
    waWebhookUrl: String(input.waWebhookUrl || '').trim().slice(0, 300),
    updatedAt: serverTimestamp()
  };
  if (clean.waWebhookUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[^\s]+$/i.test(clean.waWebhookUrl)) {
    throw new Error('URL Webhook WhatsApp GAS mesti bermula dengan https://script.google.com/macros/s/');
  }
  await setDoc(doc(db, 'settings', 'modules'), clean, { merge: true });
  return clean;
}

export async function getSheetsSyncConfig() {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const snap = await getDoc(doc(db, 'settings', 'sheets_sync'));
  const data = snap.exists() ? snap.data() : {};
  return {
    webhookUrl: data.webhookUrl || '',
    syncToken: data.syncToken || '',
    sheetUrl: data.sheetUrl || appOptions.legacySheetUrl || '',
    lastSyncAt: data.lastSyncAt || '',
    lastSyncCount: Number(data.lastSyncCount || 0),
    lastSyncBy: data.lastSyncBy || ''
  };
}

export async function saveSheetsSyncConfig(input) {
  await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const webhookUrl = String(input.webhookUrl || '').trim();
  const syncToken = String(input.syncToken || '').trim();
  const sheetUrl = String(input.sheetUrl || '').trim();
  if (webhookUrl && !/^https:\/\/script\.google\.com\/macros\/s\/[^\s]+$/i.test(webhookUrl)) {
    throw new Error('URL Web App GAS mesti bermula dengan https://script.google.com/macros/s/');
  }
  if (sheetUrl && !/^https:\/\/docs\.google\.com\/spreadsheets\/[^\s]+$/i.test(sheetUrl)) {
    throw new Error('Pautan Google Sheets mesti pautan HTTPS yang sah.');
  }
  const payload = {
    webhookUrl,
    syncToken,
    sheetUrl,
    updatedAt: serverTimestamp()
  };
  await setDoc(doc(db, 'settings', 'sheets_sync'), payload, { merge: true });
  return getSheetsSyncConfig();
}

export async function syncCampaignToSheets() {
  const { email } = await getCurrentAdminContext();
  const { db } = ensureFirebase();
  const [syncCfg, settings] = await Promise.all([getSheetsSyncConfig(), readCampaignSettings()]);
  if (!syncCfg.webhookUrl) {
    throw new Error('URL Web App GAS (SheetsMirror.gs) belum ditetapkan.');
  }
  const ordersSnap = await getDocs(query(
    collection(db, 'orders'),
    where('campaignId', '==', settings.campaignId || ''),
    orderBy('createdAt', 'desc')
  ));
  const orders = ordersSnap.docs.map(d => formatOrderDoc(d.data()));
  const body = JSON.stringify({
    action: 'syncOrders',
    token: syncCfg.syncToken || '',
    campaignId: settings.campaignId || '',
    campaignTitle: settings.title || 'Sistem Tempahan Baju',
    syncedAt: malaysiaTimestamp(),
    syncedBy: email,
    orders
  });

  // Gunakan text/plain supaya panggilan POST ke GAS /exec tidak mencetuskan CORS preflight
  const response = await fetch(syncCfg.webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* bukan JSON */ }
  if (!response.ok || (parsed && parsed.ok === false)) {
    throw new Error(parsed?.error || `Gagal menyegerak ke Google Sheets (HTTP ${response.status}).`);
  }

  const syncedAt = malaysiaTimestamp();
  await setDoc(doc(db, 'settings', 'sheets_sync'), {
    lastSyncAt: syncedAt,
    lastSyncCount: orders.length,
    lastSyncBy: email,
    sheetUrl: parsed?.sheetUrl || syncCfg.sheetUrl || '',
    updatedAt: serverTimestamp()
  }, { merge: true });

  return {
    ok: true,
    count: orders.length,
    syncedAt,
    sheetUrl: parsed?.sheetUrl || syncCfg.sheetUrl || ''
  };
}

export async function triggerWaWebhookQueue({ phone, name, message, orderId, eventType, webhookUrl, token }) {
  await getCurrentAdminContext();
  if (!webhookUrl) throw new Error('URL Webhook Notifikasi WA GAS belum dikonfigurasi.');
  const response = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'queueWa',
      token: token || '',
      phone,
      name,
      message,
      orderId,
      eventType: eventType || 'STATUS_TEMPAHAN'
    })
  });
  const text = await response.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { /* abaikan */ }
  if (!response.ok || (parsed && parsed.ok === false)) {
    throw new Error(parsed?.error || `Gagal menghantar ke antrean WhatsApp GAS (HTTP ${response.status}).`);
  }
  return parsed || { ok: true };
}

function parseMalaysiaDateToTimestamp(str) {
  if (!str || typeof str !== 'string') return Timestamp.now();
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(str.trim());
  if (!match) return Timestamp.now();
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6] || '00'}+08:00`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Timestamp.now() : Timestamp.fromMillis(ms);
}

/**
 * Import 1-klik fail eksport migrasi Google Sheets (`migrasi-tempahan-baju-*.json`)
 * terus daripada Panel Admin oleh Admin Utama (tanpa memerlukan fail kunci Service Account).
 */
export async function importMigrationJson(data, onProgress = () => {}) {
  const { email: currentEmail, profile } = await getCurrentAdminContext();
  if (!profile.isPrimary) {
    throw new Error('Hanya Admin Utama dibenarkan menjalankan import migrasi.');
  }
  if (!data || typeof data !== 'object' || (!data.campaignSettings && !Array.isArray(data.orders))) {
    throw new Error('Fail JSON tidak sah. Pastikan fail mempunyai data kempen atau senarai tempahan (orders).');
  }

  const { db, storage } = ensureFirebase();
  const campaignId = data.campaignId ?? data.campaignSettings?.campaignId ?? '';
  const campKey = campaignKeyFor(campaignId);
  const report = msg => { try { onProgress(msg); } catch { /* abaikan */ } };

  // 1. Muat naik gambar mockup sebenar ke Firebase Storage (jika ada campaignSettings)
  let mockupsUploaded = 0;
  if (data.campaignSettings) {
    const cleanCampaign = { ...data.campaignSettings };
    const validMockups = {};
    const mockupStoragePaths = {};
    if (cleanCampaign.mockupFiles && typeof cleanCampaign.mockupFiles === 'object') {
      for (const [slot, val] of Object.entries(cleanCampaign.mockupFiles)) {
        if (typeof val === 'string' && /^https:\/\//i.test(val.trim())) {
          validMockups[slot] = val.trim();
        }
      }
    }
    if (data.mockupImages && typeof data.mockupImages === 'object') {
      for (const [slot, img] of Object.entries(data.mockupImages)) {
        if (!Object.prototype.hasOwnProperty.call(MOCKUP_SLOTS, slot) || !img?.base64) continue;
        const mime = img.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
        const destPath = `mockups/${campKey}/${slot}.${ext}`;
        report(`Memuat naik gambar mockup ${MOCKUP_SLOTS[slot]}…`);
        const bytes = base64ToUint8Array(img.base64);
        const mRef = ref(storage, destPath);
        await uploadBytes(mRef, new Blob([bytes], { type: mime }), { contentType: mime });
        const url = await getDownloadURL(mRef);
        validMockups[slot] = url;
        mockupStoragePaths[slot] = destPath;
        cleanCampaign[`mockup_${slot}`] = url;
        mockupsUploaded++;
      }
    }
    cleanCampaign.mockupFiles = validMockups;
    cleanCampaign.mockupStoragePaths = mockupStoragePaths;
    report('Menyimpan tetapan kempen sebenar ke Firestore…');
    await setDoc(doc(db, 'settings', 'public_campaign'), {
      ...cleanCampaign,
      updatedAt: serverTimestamp()
    });
  }

  // 2. Muat naik QR DuitNow ke Firebase Storage & simpan tetapan bayaran
  let qrUploaded = false;
  if (data.paymentSettings) {
    let qrImage = String(data.paymentSettings.qrImage || '');
    const qrMatch = /^data:(image\/(?:jpeg|png));base64,(.+)$/i.exec(qrImage);
    if (qrMatch) {
      report('Memuat naik imej QR DuitNow ke Firebase Storage…');
      const mime = qrMatch[1].toLowerCase();
      const ext = mime === 'image/png' ? 'png' : 'jpg';
      const bytes = base64ToUint8Array(qrMatch[2]);
      const qrRef = ref(storage, `payment/qr.${ext}`);
      await uploadBytes(qrRef, new Blob([bytes], { type: mime }), { contentType: mime });
      qrImage = await getDownloadURL(qrRef);
      qrUploaded = true;
    }
    report('Menyimpan butiran akaun bank rasmi…');
    await setDoc(doc(db, 'settings', 'payment'), {
      name: String(data.paymentSettings.name || ''),
      holder: String(data.paymentSettings.holder || ''),
      account: String(data.paymentSettings.account || ''),
      qrImage,
      qrCrop: Boolean(data.paymentSettings.qrCrop),
      revision: String(data.paymentSettings.revision || uuid()),
      updatedAt: serverTimestamp()
    });
  }

  // 3. Butiran Pembekal
  if (data.supplierDetails && typeof data.supplierDetails === 'object') {
    report('Menyimpan butiran pesanan pembekal…');
    const sup = {};
    for (const f of [...SUPPLIER_FIELDS, 'revision']) {
      sup[f] = String(data.supplierDetails[f] || '');
    }
    await setDoc(doc(db, 'supplier_details', campKey), { ...sup, updatedAt: serverTimestamp() });
  }

  // 4. Tempahan lama (idempoten mengikut ID dokumen)
  const orders = Array.isArray(data.orders) ? data.orders : [];
  let ordersImported = 0;
  for (const order of orders) {
    if (!order?.id) continue;
    report(`Mengimport tempahan ${ordersImported + 1}/${orders.length}…`);
    await setDoc(doc(db, 'orders', String(order.id)), {
      ...order,
      id: String(order.id),
      campaignId,
      status: ADMIN_STATUSES.includes(order.status) ? order.status : 'Baharu',
      createdAt: parseMalaysiaDateToTimestamp(order.timestamp || order.date),
      updatedAt: serverTimestamp()
    }, { merge: true });
    ordersImported++;
  }

  // 5. Log Audit lama (idempoten mengikut eventId)
  const auditLogs = Array.isArray(data.auditLogs) ? data.auditLogs : [];
  let auditImported = 0;
  for (const ev of auditLogs) {
    if (!ev?.eventId) continue;
    report(`Mengimport jejak audit ${auditImported + 1}/${auditLogs.length}…`);
    await setDoc(doc(db, 'audit_logs', String(ev.eventId)), {
      eventId: String(ev.eventId),
      campaignId,
      time: String(ev.time || ''),
      orderId: String(ev.orderId || ''),
      previous: String(ev.previous || ''),
      next: String(ev.next || ''),
      action: String(ev.action || 'Kemas kini status'),
      actor: String(ev.actor || currentEmail).toLowerCase(),
      actorName: String(ev.actorName || ''),
      undoId: String(ev.undoId || ''),
      detail: String(ev.detail || ''),
      createdAt: parseMalaysiaDateToTimestamp(ev.time)
    });
    auditImported++;
  }

  // 6. Kemas kini pembilang atomik tanpa menurunkan nombor sedia ada
  const targetLastNumber = Math.max(Number(data.suggestedLastNumber || 0), orders.length);
  const counterRef = doc(db, 'counters', `orders_${campKey}`);
  const finalCounter = await runTransaction(db, async tx => {
    const snap = await tx.get(counterRef);
    const existing = snap.exists() && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
    const nextVal = Math.max(existing, targetLastNumber);
    tx.set(counterRef, { lastNumber: nextVal, updatedAt: serverTimestamp() });
    return nextVal;
  });

  // 7. Direktori Pentadbir & Keselamatan PIN (tulis akaun sendiri di hujung supaya sesi kekal sah)
  const admins = Array.isArray(data.admins) ? data.admins : [];
  let adminsImported = 0;
  const pickAdminDoc = (a, mail) => {
    const out = {
      email: mail,
      username: String(a.username || ''),
      name: String(a.name || mail),
      role: String(a.role || (a.isPrimary ? 'Admin Utama' : 'Pentadbir')),
      phone: String(a.phone || ''),
      active: Boolean(a.active),
      isPrimary: Boolean(a.isPrimary),
      date: String(a.date || ''),
      pinSalt: String(a.pinSalt || ''),
      pinHash: String(a.pinHash || ''),
      temporary: Boolean(a.temporary),
      sessionEpoch: String(a.sessionEpoch || ''),
      updatedAt: serverTimestamp()
    };
    return out;
  };
  let selfAdmin = null;
  for (const a of admins) {
    const mail = String(a?.email || '').trim().toLowerCase();
    if (!mail) continue;
    if (mail === currentEmail) {
      selfAdmin = pickAdminDoc({ ...a, active: true, isPrimary: true }, mail);
      continue;
    }
    report(`Mengimport pentadbir ${mail}…`);
    await setDoc(doc(db, 'admins', mail), pickAdminDoc(a, mail), { merge: true });
    adminsImported++;
  }
  if (data.adminSecurity) {
    report('Menyimpan konfigurasi PIN keselamatan…');
    await setDoc(doc(db, 'admin_security', 'config'), {
      sharedPinSalt: String(data.adminSecurity.sharedPinSalt || ''),
      sharedPinHash: String(data.adminSecurity.sharedPinHash || ''),
      directoryRevision: String(data.adminSecurity.directoryRevision || uuid()),
      updatedAt: serverTimestamp()
    });
    if (data.adminSecurity.masterPinSalt || data.adminSecurity.masterPinHash) {
      await setDoc(doc(db, 'admin_security', 'master'), {
        masterPinSalt: String(data.adminSecurity.masterPinSalt || ''),
        masterPinHash: String(data.adminSecurity.masterPinHash || ''),
        attempts: null,
        updatedAt: serverTimestamp()
      });
    }
  }
  if (selfAdmin) {
    await setDoc(doc(db, 'admins', currentEmail), selfAdmin, { merge: true });
    adminsImported++;
    const effectiveHash = selfAdmin.pinHash || data.adminSecurity?.sharedPinHash || '';
    if (effectiveHash) {
      writeLocalSession(PIN_SESSION_KEY, {
        email: currentEmail,
        token: `${currentEmail}:${effectiveHash}:${selfAdmin.sessionEpoch || ''}`
      });
    }
  }

  return {
    mockupsUploaded,
    qrUploaded,
    ordersImported,
    auditImported,
    adminsImported,
    lastNumber: finalCounter
  };
}

// ============================================================================
// Pembilang Pelawat Laman (Website Visitor Counter)
// ============================================================================

const VISIT_SESSION_KEY = 'dm_site_visit_counted_v1';

export async function recordSiteVisit() {
  const { db } = ensureFirebase();
  const visitRef = doc(db, 'counters', 'site_visits');
  let counted = false;
  try {
    counted = sessionStorage.getItem(VISIT_SESSION_KEY) === '1';
  } catch { /* abaikan jika sessionStorage disekat */ }

  if (!counted) {
    try {
      const next = await runTransaction(db, async tx => {
        const snap = await tx.get(visitRef);
        const current = snap.exists() && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
        const val = current + 1;
        tx.set(visitRef, { lastNumber: val, updatedAt: serverTimestamp() });
        return val;
      });
      try { sessionStorage.setItem(VISIT_SESSION_KEY, '1'); } catch { /* abaikan */ }
      return { count: next };
    } catch {
      /* jatuh balik ke baca sahaja di bawah */
    }
  }

  try {
    const snap = await getDoc(visitRef);
    const val = snap.exists() && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
    return { count: val };
  } catch {
    return { count: 0 };
  }
}

export function subscribeSiteVisits(onUpdate) {
  try {
    const { db } = ensureFirebase();
    return onSnapshot(
      doc(db, 'counters', 'site_visits'),
      snap => {
        const val = snap.exists() && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
        if (typeof onUpdate === 'function') onUpdate(val);
      },
      () => {}
    );
  } catch {
    return () => {};
  }
}
