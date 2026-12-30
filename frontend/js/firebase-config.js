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
  apiKey: 'AIzaSyA4aWR9omR4pdvPnHlvD1vNloiZdhKC1R4',
  authDomain: 'sistem-tempahan-baju-5a05a.firebaseapp.com',
  projectId: 'sistem-tempahan-baju-5a05a',
  storageBucket: 'sistem-tempahan-baju-5a05a.firebasestorage.app',
  messagingSenderId: '707009610020',
  appId: '1:707009610020:web:6a497b034d0a08565973b1',
  measurementId: 'G-YDMS2LECKV'
};

/**
 * Tetapan tambahan aplikasi web Firebase.
 */
export const appOptions = {
  // Awalan nombor siri tempahan baharu (contoh: DM2-01)
  orderPrefix: 'DM2',
  // Panjang minimum digit nombor siri (2 -> 01, 02, ..., 99, 100)
  orderSerialDigits: 2,
  // Laluan halaman Borang Pembeli dan Panel Admin
  buyerUrl: './index.html',
  adminUrl: './admin.html',
  // Tetapan mampatan imej resit di pelayar (sebelum muat naik ke Firebase Storage)
  receiptMaxWidth: 800,
  receiptJpegQuality: 0.6,
  // Pautan rujukan Google Sheets & Drive lama (untuk arkib pentadbir sahaja)
  legacySheetUrl: 'https://docs.google.com/spreadsheets/d/1S1VVxtvP77GmTyRv9yKhrYOzP5vBLxYcygI-5yKduNk/edit',
  legacyDriveUrl: 'https://drive.google.com/drive/folders/1MPqeZkdszJDcNqCjTCjOcz2S7zUlB1F_'
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !String(firebaseConfig.apiKey).startsWith('ISI_') &&
    !String(firebaseConfig.projectId).startsWith('ISI_')
  );
}
