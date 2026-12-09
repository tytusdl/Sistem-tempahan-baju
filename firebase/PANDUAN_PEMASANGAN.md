# Panduan Pemasangan & Migrasi ke Firebase (Sistem Tempahan Baju Divine Mercy)

Panduan ini menerangkan langkah demi langkah memindahkan pangkalan data **Sistem Tempahan Baju Divine Mercy** daripada Google Sheets / Google Apps Script ke **Firebase (Cloud Firestore + Firebase Storage + Firebase Authentication)** tanpa kehilangan rekod sedia ada.

> **Penting:** Rekod di Google Sheets dan resit di Google Drive **tidak akan dipadam**. Data lama diimport masuk ke Firestore dan pautan resit Google Drive lama kekal berfungsi dalam Panel Admin.

---

## Struktur Fail Pakej Firebase

```text
Sistem-tempahan-baju/
├── firebase.json                     # Konfigurasi rasmi Firebase CLI di akar projek (rules, indexes, hosting)
├── .firebaserc                       # Projek lalai Firebase (sistem-tempahan-baju-5a05a)
├── Panduan_Pasang.html               # Panduan pemasangan interaktif satu fail HTML (buka terus dalam pelayar)
├── apps-script/
│   ├── SheetsMirror.gs               # Webhook cerminan pukal Firebase -> Google Sheets
│   └── NotifikasiWA.gs               # Modul antrean notifikasi WhatsApp Fonnte (pemicu 1 minit)
├── firebase/
│   ├── firestore.rules               # Aturan keselamatan Cloud Firestore (diperketat + pengasingan PIN Induk)
│   ├── firestore.indexes.json        # Indeks komposit Firestore
│   ├── storage.rules                 # Aturan keselamatan Firebase Storage
│   ├── build-panduan.mjs             # Penjana semula Panduan_Pasang.html
│   ├── PANDUAN_PEMASANGAN.md         # Panduan ini
│   └── migration/
│       ├── export-sheets.gs          # Skrip Apps Script untuk eksport Google Sheets ke JSON
│       ├── import-to-firestore.mjs   # Skrip Node.js untuk import JSON ke Firestore
│       └── package.json
└── frontend/
    ├── index.html                    # Borang Pembeli versi Firebase + PWA + Modul Fasa 4
    ├── admin.html                    # Panel Admin versi Firebase (masa nyata onSnapshot + Resit/WA + Sync Sheets)
    ├── manifest.json                 # Manifes aplikasi PWA (Install as App)
    ├── sw.js                         # Service Worker PWA (network-first HTML)
    ├── icons/icon.svg                # Ikon aplikasi PWA
    ├── build-frontend.mjs            # Skrip bina semula index.html & admin.html dari apps-script/
    └── js/
        ├── firebase-config.js        # Konfigurasi firebaseConfig projek anda
        ├── firebase-db.js            # Lapisan Firestore, Storage, Auth, runTransaction & mampatan resit
        ├── gas-firebase-bridge.js    # Penyambung antara UI asal dengan Firebase
        ├── pwa-register.js           # Pendaftaran Service Worker & butang Pasang Aplikasi
        └── phase4-modules.js         # Resit Thermal 58/80mm, Kwitansi PDF Ber-QR, WhatsApp & Sync Sheets
```

---

## Langkah 1: Cipta Projek & Aktifkan Perkhidmatan di Firebase Console

1. Buka [Firebase Console](https://console.firebase.google.com) dan klik **Create a project**.
2. Masukkan nama projek (contoh: `tempahan-baju-divine-mercy`) dan ikut langkah hingga selesai.
3. **Aktifkan Cloud Firestore:**
   - Pada menu kiri, pilih **Build > Firestore Database** > klik **Create database**.
   - Pilih lokasi pelayan terdekat (contoh: `asia-southeast1` / Singapore).
   - Pilih **Start in production mode** > klik **Create**.
4. **Aktifkan Firebase Storage:**
   - Pada menu kiri, pilih **Build > Storage** > klik **Get started**.
   - Pilih lokasi yang sama (`asia-southeast1`) > klik **Done**.
5. **Aktifkan Google Sign-In (untuk Panel Admin):**
   - Pada menu kiri, pilih **Build > Authentication** > klik **Get started**.
   - Di tab **Sign-in method**, klik **Google** > hidupkan **Enable** > pilih **Project support email** > klik **Save**.
   - Di tab **Settings > Authorized domains**, pastikan domain hos anda (contoh: `nama.github.io`, `nama.web.app`, atau `nama.vercel.app`) disenaraikan.
6. **Dapatkan `firebaseConfig`:**
   - Klik ikon gear **Project settings** > tab **General**.
   - Tatal ke bahagian **Your apps** > klik ikon Web (`</>`).
   - Daftar nama app (contoh: `tempahan-baju-web`) > salin objek `firebaseConfig`.

---

## Langkah 2: Pasang Aturan Keselamatan & Indeks

### A. Cloud Firestore Rules
1. Di Firebase Console, buka **Build > Firestore Database > Rules**.
2. Salin keseluruhan kandungan fail `firebase/firestore.rules` dan tampal ke dalam editor.
3. Klik **Publish**.

### B. Firebase Storage Rules
1. Di Firebase Console, buka **Build > Storage > Rules**.
2. Salin keseluruhan kandungan fail `firebase/storage.rules` dan tampal ke dalam editor.
3. Klik **Publish**.

### C. Indeks Komposit Firestore
1. Buka **Build > Firestore Database > Indexes > Composite**.
2. Tambah indeks berikut (atau jalankan `firebase deploy --only firestore:indexes` jika menggunakan Firebase CLI):
   - Koleksi `orders`: `campaignId` (Ascending), `createdAt` (Descending).
   - Koleksi `audit_logs`: `campaignId` (Ascending), `createdAt` (Descending).

---

## Langkah 3: Import Data Lama dari Google Sheets & Set Nombor Terakhir

1. **Eksport daripada Google Sheets (tiada data dipadam):**
   - Buka Google Sheet projek sedia ada > klik **Extensions > Apps Script**.
   - Klik ikon **+** di sebelah **Files** > pilih **Script** > namakan `ExportFirebase`.
   - Tampal kandungan `firebase/migration/export-sheets.gs` dan klik **Save**.
   - Pilih fungsi `exportAllToFirebaseJson` di bar atas dan klik **Run**.
   - Buka **Execution log**, salin pautan fail JSON di Google Drive, dan muat turun fail tersebut ke komputer anda (contoh: `migrasi-tempahan-baju.json`).
   - **Jangan commit fail JSON ini ke Git.**
2. **Dapatkan Kunci Service Account (untuk import sekali sahaja):**
   - Di Firebase Console > **Project settings > Service accounts** > klik **Generate new private key**.
   - Simpan fail tersebut sebagai `firebase/migration/serviceAccountKey.json` (**jangan commit ke Git**).
3. **Semak dahulu dengan mod `--dry-run`:**
   ```bash
   cd firebase/migration
   npm install
   node import-to-firestore.mjs --service-account ./serviceAccountKey.json --file ./migrasi-tempahan-baju.json --dry-run
   ```
4. **Jalankan import sebenar ke Cloud Firestore:**
   ```bash
   node import-to-firestore.mjs --service-account ./serviceAccountKey.json --file ./migrasi-tempahan-baju.json
   ```
   Skrip ini akan:
   - Mengimport semua tempahan, item, audit trail, tetapan kempen, butiran bayaran, pesanan pembekal, dan akaun pentadbir (termasuk hash PIN sedia ada) secara **idempoten** (tiada duplikasi jika dijalankan semula).
   - Mengekalkan pautan resit Google Drive lama pada setiap rekod.
   - Menetapkan `counters/orders_<campaignKey>.lastNumber` kepada nombor tempahan tertinggi supaya tempahan baharu bersambung tanpa bertindih (contoh: selepas 145, tempahan seterusnya ialah `DM2-000146`).
5. **Semak baris terakhir di Google Sheet** sebelum menukar pautan rasmi kepada pembeli untuk memastikan tiada tempahan baharu yang masuk semasa proses eksport.

---

## Langkah 4: Kemas Kini Konfigurasi & Deploy Frontend

1. Buka `frontend/js/firebase-config.js` dan gantikan semua nilai `ISI_...` dengan nilai `firebaseConfig` daripada Langkah 1.
2. (Pilihan) Isi `legacySheetUrl` dan `legacyDriveUrl` dalam `appOptions` jika mahu pautan arkib Google Sheets/Drive dipaparkan dalam Panel Admin.
3. Muat naik folder `frontend/` ke hos pilihan anda:
   - **Firebase Hosting (disyorkan):** jalankan dari direktori akar projek:
     ```bash
     npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage,hosting --project sistem-tempahan-baju-5a05a
     ```
   - **GitHub Pages:** terbitkan folder `frontend/` (atau salin isinya ke branch `gh-pages`).
   - **Vercel / Netlify:** tetapkan *Output Directory* kepada `frontend`.
4. Pautan aplikasi selepas deploy:
   - **Borang Pembeli:** `https://<domain-anda>/index.html`
   - **Panel Admin:** `https://<domain-anda>/admin.html`

> **Nota:** Jika anda mengemas kini reka bentuk dalam `apps-script/Borang.html` atau `apps-script/Admin.html` pada masa depan, jalankan `node frontend/build-frontend.mjs` untuk menjana semula `frontend/index.html` dan `frontend/admin.html`.

---

## Langkah 5: Senarai Semak Ujian & Penyelesaian Masalah

| Semakan | Cara Uji | Hasil Dijangka |
| --- | --- | --- |
| Simpan tempahan baharu | Hantar tempahan `UJIAN` bersama gambar resit (>2 MB) melalui `index.html`. | Gambar dimampatkan di pelayar (maks 800px, JPEG 0.6), masuk ke Storage `receipts/...` dan dokumen muncul dalam Firestore `orders`. |
| Nombor siri berurutan | Hantar 2 tempahan percubaan berturut-turut. | Nombor siri bersambung selepas `lastNumber` tanpa bertindih (contoh: `DM2-000146`, `DM2-000147`). |
| Kemas kini masa nyata | Buka `admin.html` di satu tab dan hantar tempahan di tab lain. | Rekod baharu muncul serta-merta tanpa refresh; status menunjukkan `Data Firebase masa nyata aktif`. |
| Resit lama Google Drive | Klik **Lihat resit** pada tempahan lama yang diimport. | Dialog memaparkan butang **Buka Resit di Google Drive** dan membuka fail asal dengan betul. |
| Status, Audit & Undo | Tukar status tempahan ke **Disahkan**, kemudian uji **Buat asal**. | Status berubah, rekod audit baharu tercipta, dan **Buat asal** memulihkan status asal. |

### Penyelesaian Masalah Ringkas

- **Ralat `permission-denied` pada Panel Admin:** Pastikan e-mel Google anda wujud dalam koleksi Firestore `admins/{email}` (huruf kecil) dengan medan `active: true`, dan aturan dalam `firestore.rules` telah diterbitkan (**Publish**).
- **Ralat indeks (`The query requires an index`):** Klik pautan terus yang tertera dalam konsol pelayar (F12) untuk mencipta indeks komposit Firestore secara automatik, atau deploy `firebase/firestore.indexes.json`.
- **Paparan lama tidak berubah selepas deploy:** Tekan `Ctrl + Shift + R` (Windows/Linux) atau `Cmd + Shift + R` (Mac) untuk membersihkan cache pelayar.
- **Had pelan percuma (Spark Plan):** Pantau penggunaan di **Firebase Console > Usage and billing** (Firestore: 50,000 bacaan / 20,000 tulisan sehari; Storage: 5 GB storan / 1 GB muat turun sehari). Mampatan imej 800px/JPEG 0.6 membantu menjimatkan kuota Storage dengan ketara.
