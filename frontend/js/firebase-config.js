/**
 * Konfigurasi Firebase untuk Sistem Tempahan Baju Divine Mercy.
 *
 * Cara mendapatkan nilai ini:
 * 1. Buka Firebase Console (https://console.firebase.google.com).
 * 2. Pilih projek anda > klik ikon gear (Project settings) > tab General.
 * 3. Tatal ke bahagian "Your apps" > pilih app Web (</>) > salin objek firebaseConfig.
 * 4. Gantikan nilai "ISI_..." di bawah dengan nilai sebenar projek anda.
 */
export const firebaseConfig = {
  apiKey: 'ISI_API_KEY_ANDA',
  authDomain: 'ISI_PROJECT_ID.firebaseapp.com',
  projectId: 'ISI_PROJECT_ID',
  storageBucket: 'ISI_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'ISI_MESSAGING_SENDER_ID',
  appId: 'ISI_APP_ID'
};

/**
 * Tetapan tambahan aplikasi web Firebase.
 */
export const appOptions = {
  // Awalan nombor siri tempahan baharu (contoh: DM2-000001)
  orderPrefix: 'DM2',
  // Panjang digit nombor siri (6 -> 000001)
  orderSerialDigits: 6,
  // Laluan halaman Borang Pembeli dan Panel Admin
  buyerUrl: './index.html',
  adminUrl: './admin.html',
  // Tetapan mampatan imej resit di pelayar (sebelum muat naik ke Firebase Storage)
  receiptMaxWidth: 800,
  receiptJpegQuality: 0.6,
  // Pautan rujukan Google Sheets & Drive lama (pilihan, untuk arkib sahaja)
  legacySheetUrl: '',
  legacyDriveUrl: ''
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !String(firebaseConfig.apiKey).startsWith('ISI_') &&
    !String(firebaseConfig.projectId).startsWith('ISI_')
  );
}
