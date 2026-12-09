#!/usr/bin/env node
/**
 * Penjana Panduan Pemasangan Interaktif satu fail HTML (Panduan_Pasang.html)
 * yang menyematkan kandungan terkini berkas peraturan Firebase & skrip Apps Script.
 *
 * Jalankan: node firebase/build-panduan.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
}

const STATION_FILES = [
  {
    id: 'firestore_rules',
    name: 'firestore.rules',
    dest: 'Firebase Console → Build → Firestore Database → Rules → Publish',
    desc: 'Aturan keselamatan Cloud Firestore yang telah diperketat (pengasingan PIN Induk, anti-XSS resit, validasi 26 medan tempahan & audit kekal).',
    content: readRepoFile('firebase/firestore.rules')
  },
  {
    id: 'storage_rules',
    name: 'storage.rules',
    dest: 'Firebase Console → Build → Storage → Rules → Publish',
    desc: 'Aturan Firebase Storage: pembeli awam hanya boleh muat naik resit (maks 5 MB) semasa kempen dibuka; hanya admin aktif boleh membaca resit.',
    content: readRepoFile('firebase/storage.rules')
  },
  {
    id: 'firestore_indexes',
    name: 'firestore.indexes.json',
    dest: 'Firebase CLI (firebase deploy --only firestore:indexes) atau Console → Indexes',
    desc: 'Indeks komposit untuk carian tempahan & jejak audit mengikut campaignId dan createdAt.',
    content: readRepoFile('firebase/firestore.indexes.json')
  },
  {
    id: 'export_sheets',
    name: 'ExportFirebase.gs',
    dest: 'Google Sheets lama → Extensions → Apps Script → + Script → ExportFirebase',
    desc: 'Skrip baca-sahaja untuk mengeksport data tempahan, item, audit, tetapan & pentadbir ke fail JSON (tanpa memadam data lama).',
    content: readRepoFile('firebase/migration/export-sheets.gs')
  },
  {
    id: 'sheets_mirror',
    name: 'SheetsMirror.gs',
    dest: 'Projek Apps Script baharu (Webhook Cerminan) → Tampal ke Code.gs / SheetsMirror.gs → Deploy Web App',
    desc: 'Webhook REST Google Apps Script untuk menerima penyegerakan pukal (batch sync) dari Firebase ke tab Mirror · Tempahan, Item & Ringkasan Zon.',
    content: readRepoFile('apps-script/SheetsMirror.gs')
  },
  {
    id: 'notifikasi_wa',
    name: 'NotifikasiWA.gs',
    dest: 'Projek Apps Script yang sama dengan SheetsMirror.gs → + Script → NotifikasiWA → Jalankan pasangTriggerNotifikasiWA()',
    desc: 'Modul antrean notifikasi WhatsApp automatik melalui Fonnte API (pemicu 1 minit, normalisasi nombor Malaysia 60..., token rahsia dalam Script Properties).',
    content: readRepoFile('apps-script/NotifikasiWA.gs')
  }
];

// Elakkan penutupan tag </script> secara tidak sengaja dalam JSON terbenam
const embeddedStationJson = JSON.stringify(STATION_FILES).replace(/<\//g, '<\\/');

const html = `<!doctype html>
<html lang="ms">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Panduan Pemasangan Interaktif · Sistem Tempahan Baju Divine Mercy</title>
  <style>
    :root {
      --wine: #6B1A24;
      --deep: #4D0211;
      --gold: #C59B27;
      --gold-soft: #F4ECD8;
      --ivory: #FDF9F3;
      --sand: #F2ECE3;
      --panel: #FFFFFF;
      --ink: #251D1C;
      --muted: #665353;
      --line: #E4DFD5;
      --green: #087850;
      --green-bg: #EEFBF4;
      --red: #A92442;
      --red-bg: #FFF2F4;
      --radius: 14px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font: 15px/1.6 "Plus Jakarta Sans", system-ui, -apple-system, Segoe UI, sans-serif;
      color: var(--ink);
      background: var(--ivory);
    }
    h1, h2, h3 { font-family: Newsreader, Georgia, serif; color: var(--deep); margin: 0; line-height: 1.2; }
    a { color: var(--wine); }
    code { background: var(--sand); padding: 2px 6px; border-radius: 5px; font-size: 0.9em; color: var(--deep); }
    .hero {
      background: linear-gradient(135deg, var(--wine), var(--deep));
      color: var(--ivory);
      padding: 28px 20px 24px;
      border-bottom: 4px solid var(--gold);
    }
    .hero-inner, .layout { max-width: 1180px; margin: 0 auto; }
    .hero h1 { color: var(--ivory); font-size: clamp(24px, 3.6vw, 36px); }
    .hero p { margin: 8px 0 0; color: var(--gold-soft); max-width: 780px; font-size: 14px; }
    .progress-wrap {
      margin-top: 18px;
      background: rgba(255,255,255,.12);
      border: 1px solid rgba(244,236,216,.28);
      border-radius: 12px;
      padding: 12px 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .progress-bar-track { flex: 1 1 220px; height: 10px; background: rgba(255,255,255,.22); border-radius: 999px; overflow: hidden; }
    .progress-bar-fill { height: 100%; width: 0%; background: var(--gold); transition: width .25s ease; }
    .progress-meta { font-size: 13px; font-weight: 700; color: #fff; white-space: nowrap; }
    .btn-ghost {
      background: rgba(255,255,255,.14); color: #fff; border: 1px solid rgba(255,255,255,.32);
      border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .btn-ghost:hover { background: rgba(255,255,255,.24); }

    .layout { display: grid; grid-template-columns: 260px minmax(0, 1fr); gap: 22px; padding: 22px 20px 56px; align-items: start; }
    @media (max-width: 860px) { .layout { grid-template-columns: 1fr; } .rail { position: static !important; } }

    .rail {
      position: sticky; top: 16px; background: var(--panel); border: 1px solid var(--line);
      border-radius: var(--radius); padding: 14px; box-shadow: 0 6px 20px rgba(77,2,17,.05);
    }
    .rail h2 { font-size: 16px; margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
    .rail-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
    .rail-btn {
      width: 100%; text-align: left; background: transparent; border: 1px solid transparent;
      border-radius: 10px; padding: 9px 11px; cursor: pointer; display: flex; align-items: center; gap: 9px;
      color: var(--ink); font: 600 13px/1.35 inherit;
    }
    .rail-btn:hover { background: var(--sand); }
    .rail-btn[aria-current="step"] { background: #FDF2F4; border-color: #E7B8C0; color: var(--wine); }
    .rail-dot {
      width: 22px; height: 22px; border-radius: 999px; flex: none; display: grid; place-items: center;
      font-size: 11px; font-weight: 800; background: var(--sand); color: var(--muted);
    }
    .rail-btn.is-done .rail-dot { background: var(--green); color: #fff; }

    .stage-stack { display: grid; gap: 20px; min-width: 0; }
    .card {
      background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius);
      padding: 20px 22px; box-shadow: 0 6px 20px rgba(77,2,17,.04); min-width: 0; overflow: hidden;
    }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
    .pill {
      display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
      padding: 3px 9px; border-radius: 999px; background: var(--gold-soft); color: var(--deep);
    }
    .check-list { list-style: none; margin: 12px 0 0; padding: 0; display: grid; gap: 10px; }
    .check-item {
      display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px;
      border: 1px solid var(--line); border-radius: 10px; background: #FFFDFA;
    }
    .check-item input[type="checkbox"] { margin-top: 3px; width: 17px; height: 17px; accent-color: var(--green); cursor: pointer; }
    .check-item.checked { background: var(--green-bg); border-color: #B7EAD1; }
    .check-item label { cursor: pointer; flex: 1; font-size: 14px; }

    .next-highlight {
      background: linear-gradient(135deg, #FDF2F4, #FAF6EE);
      border: 1px solid #E5BFC6; border-left: 4px solid var(--wine);
      border-radius: 12px; padding: 14px 16px; margin-bottom: 14px;
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px;
    }
    .station-grid { display: grid; gap: 12px; }
    .file-card { border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; background: #fff; }
    .file-card.done { border-color: #B7EAD1; background: #FAFFFC; }
    .file-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .file-name { font: 700 15px/1.2 ui-monospace, Consolas, monospace; color: var(--deep); }
    .file-dest { font-size: 12px; color: var(--wine); font-weight: 600; margin-top: 3px; }
    .file-desc { font-size: 13px; color: var(--muted); margin: 6px 0 10px; }
    .btn-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .btn {
      background: var(--wine); color: #fff; border: 1px solid var(--wine); border-radius: 8px;
      padding: 7px 13px; font: 600 13px/1.2 inherit; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 5px;
    }
    .btn:hover { background: var(--deep); }
    .btn.secondary { background: #fff; color: var(--deep); border-color: #D9CBBA; }
    .btn.secondary:hover { background: var(--sand); }
    .btn.green { background: var(--green); border-color: var(--green); color: #fff; }

    pre.code-box {
      margin: 10px 0 0; background: #1E1617; color: #F7EFE6; padding: 12px 14px;
      border-radius: 10px; overflow: auto; max-height: 300px; font: 12px/1.45 ui-monospace, Consolas, monospace;
    }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 12px; margin-top: 12px; }
    .field { display: grid; gap: 4px; font-size: 12px; font-weight: 700; color: var(--deep); }
    .field input {
      padding: 8px 10px; border: 1px solid #D9CBBA; border-radius: 8px;
      font: 400 13px/1.3 inherit; background: var(--ivory); color: var(--ink);
    }

    details.faq { border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; background: #FFFDFA; }
    details.faq + details.faq { margin-top: 8px; }
    details.faq summary { cursor: pointer; font-weight: 700; color: var(--deep); font-size: 14px; }
    details.faq p { margin: 8px 0 0; font-size: 13.5px; color: var(--muted); }

    dialog.copy-fallback {
      border: 1px solid var(--line); border-radius: 14px; max-width: 640px; width: calc(100% - 24px);
      padding: 18px; box-shadow: 0 20px 50px rgba(0,0,0,.28);
    }
    dialog.copy-fallback textarea { width: 100%; height: 240px; font: 12px ui-monospace, monospace; padding: 8px; border-radius: 8px; border: 1px solid var(--line); }
    .toast {
      position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%);
      background: var(--deep); color: #fff; padding: 10px 16px; border-radius: 999px;
      font-size: 13px; font-weight: 600; box-shadow: 0 10px 26px rgba(0,0,0,.25);
      opacity: 0; pointer-events: none; transition: opacity .2s ease; z-index: 9999;
    }
    .toast.show { opacity: 1; }
  </style>
</head>
<body>
  <header class="hero">
    <div class="hero-inner">
      <h1>Panduan Pemasangan Interaktif · Sistem Tempahan Baju Divine Mercy</h1>
      <p>Aliran kerja lengkap TytusPROsheet: Firebase (Cloud Firestore + Storage + Auth + PWA), Cerminan Google Sheets, Resit Thermal 58/80mm, Kwitansi PDF Ber-QR & Notifikasi WhatsApp.</p>
      <div class="progress-wrap">
        <div class="progress-bar-track"><div class="progress-bar-fill" id="progressFill"></div></div>
        <div class="progress-meta" id="progressText">0 / 0 langkah selesai (0%)</div>
        <button type="button" class="btn-ghost" id="btnResetProgress">Set Semula Kemajuan</button>
      </div>
    </div>
  </header>

  <div class="layout">
    <nav class="rail" aria-label="Rel Navigasi Tahap">
      <h2>6 Tahap Pemasangan</h2>
      <ul class="rail-list" id="railList">
        <li><button type="button" class="rail-btn" data-jump="tahap1" aria-current="step"><span class="rail-dot">1</span>Asas Projek Firebase</button></li>
        <li><button type="button" class="rail-btn" data-jump="tahap2"><span class="rail-dot">2</span>Stasiun Salin Kod Backend</button></li>
        <li><button type="button" class="rail-btn" data-jump="tahap3"><span class="rail-dot">3</span>Migrasi Data Sheets Lama</button></li>
        <li><button type="button" class="rail-btn" data-jump="tahap4"><span class="rail-dot">4</span>Cerminan Sheets & WA Fonnte</button></li>
        <li><button type="button" class="rail-btn" data-jump="tahap5"><span class="rail-dot">5</span>Penjana Konfigurasi & Deploy</button></li>
        <li><button type="button" class="rail-btn" data-jump="tahap6"><span class="rail-dot">6</span>Ujian & Penyelesaian Masalah</button></li>
      </ul>
    </nav>

    <main class="stage-stack">
      <!-- TAHAP 1 -->
      <section class="card" id="tahap1">
        <div class="card-head">
          <div>
            <span class="pill">Tahap 1</span>
            <h2>Persediaan Projek Firebase & Pengesahan Google</h2>
          </div>
        </div>
        <p style="margin:0;color:var(--muted);font-size:14px">Sediakan perkhidmatan asas di <a href="https://console.firebase.google.com" target="_blank" rel="noopener">Firebase Console</a> bagi projek anda sebelum menerbitkan aturan keselamatan.</p>
        <ul class="check-list">
          <li class="check-item"><input type="checkbox" id="chk_fb_firestore"><label for="chk_fb_firestore">Aktifkan <strong>Cloud Firestore</strong> (mod <em>Production</em>, lokasi <code>asia-southeast1</code> / Singapore).</label></li>
          <li class="check-item"><input type="checkbox" id="chk_fb_storage"><label for="chk_fb_storage">Aktifkan <strong>Firebase Storage</strong> di lokasi yang sama (<code>asia-southeast1</code>) untuk menyimpan resit & mockup.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_fb_auth"><label for="chk_fb_auth">Aktifkan <strong>Authentication → Sign-in method → Google</strong> dan daftarkan domain hos anda dalam <em>Authorized domains</em> (contoh: <code>sistem-tempahan-baju-5a05a.web.app</code> atau domain Vercel/GitHub Pages).</label></li>
          <li class="check-item"><input type="checkbox" id="chk_fb_admin"><label for="chk_fb_admin">Pastikan akaun Admin Utama wujud dalam koleksi Firestore <code>admins/&lt;emel-huruf-kecil&gt;</code> dengan <code>active: true</code> dan <code>isPrimary: true</code> (atau diimport melalui Tahap 3).</label></li>
          <li class="check-item"><input type="checkbox" id="chk_fb_apikey"><label for="chk_fb_apikey">(Disyorkan) Hadkan <em>API Key</em> Web pada Google Cloud Console menggunakan <strong>HTTP Referrer Restrictions</strong> kepada domain aplikasi anda sahaja.</label></li>
        </ul>
      </section>

      <!-- TAHAP 2: COPY-PASTE STATION -->
      <section class="card" id="tahap2">
        <div class="card-head">
          <div>
            <span class="pill">Tahap 2</span>
            <h2>Stasiun Berkas Backend (Copy-Paste Station)</h2>
          </div>
        </div>
        <div class="next-highlight" id="nextFileBox"></div>
        <div class="station-grid" id="stationGrid"></div>
      </section>

      <!-- TAHAP 3 -->
      <section class="card" id="tahap3">
        <div class="card-head">
          <div>
            <span class="pill">Tahap 3</span>
            <h2>Migrasi Data Google Sheets Lama (Tanpa Kehilangan Rekod)</h2>
          </div>
        </div>
        <p style="margin:0;color:var(--muted);font-size:14px">Rekod asal di Google Sheets dan resit Google Drive <strong>tidak dipadam</strong>. Skrip import memisahkan PIN Induk ke <code>admin_security/master</code>, mengekalkan pautan resit Drive lama, dan menetapkan nombor siri akhir secara atomik.</p>
        <ul class="check-list">
          <li class="check-item"><input type="checkbox" id="chk_mig_export"><label for="chk_mig_export">Jalankan fungsi <code>exportAllToFirebaseJson()</code> daripada <code>ExportFirebase.gs</code> dan muat turun fail <code>migrasi-tempahan-baju-*.json</code> dari Google Drive (jangan commit ke Git).</label></li>
          <li class="check-item"><input type="checkbox" id="chk_mig_key"><label for="chk_mig_key">Muat turun kunci Service Account daripada <strong>Firebase Console → Project settings → Service accounts → Generate new private key</strong> dan simpan sebagai <code>firebase/migration/serviceAccountKey.json</code>.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_mig_dryrun"><label for="chk_mig_dryrun">Jalankan ujian <code>--dry-run</code> (perintah dijana di Tahap 5) untuk menyemak jumlah tempahan, audit, pentadbir, dan <code>lastNumber</code>.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_mig_live"><label for="chk_mig_live">Jalankan import sebenar ke Cloud Firestore dan semak semula tab <code>orders</code> serta <code>counters</code> di Firebase Console.</label></li>
        </ul>
      </section>

      <!-- TAHAP 4 -->
      <section class="card" id="tahap4">
        <div class="card-head">
          <div>
            <span class="pill">Tahap 4</span>
            <h2>Cerminan Google Sheets & Antrean WhatsApp Fonnte</h2>
          </div>
        </div>
        <p style="margin:0;color:var(--muted);font-size:14px">Firebase kekal sebagai pangkalan data utama yang pantas. Projek Apps Script webhook berasingan ini menyalin rekod secara pukal ke Google Sheets dan memproses antrean mesej WhatsApp secara tak segerak (non-blocking).</p>
        <ul class="check-list">
          <li class="check-item"><input type="checkbox" id="chk_gas_props"><label for="chk_gas_props">Dalam <strong>Apps Script → Project Settings → Script Properties</strong>, masukkan: <code>SPREADSHEET_ID</code>, <code>SYNC_SECRET_TOKEN</code> (jana di Tahap 5), dan (pilihan) <code>FONNTE_TOKEN</code> serta <code>WA_WEBHOOK_TOKEN</code>.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_gas_deploy"><label for="chk_gas_deploy">Klik <strong>Deploy → New deployment → Web app</strong> (<em>Execute as: Me</em>, <em>Who has access: Anyone</em>), salin URL <code>/exec</code>, dan uji pautan <code>?ping=1</code> di Tahap 5.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_gas_trigger"><label for="chk_gas_trigger">(Pilihan Fonnte) Jalankan fungsi <code>pasangTriggerNotifikasiWA()</code> sekali dalam editor Apps Script untuk mengaktifkan pemicu 1 minit.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_gas_admincfg"><label for="chk_gas_admincfg">Buka <strong>Panel Admin → butang Segerak Sheets</strong> dan <strong>butang Resit & WA</strong> untuk menyimpan URL <code>/exec</code> serta token rahsia.</label></li>
        </ul>
      </section>

      <!-- TAHAP 5: DYNAMIC CONFIG GENERATOR -->
      <section class="card" id="tahap5">
        <div class="card-head">
          <div>
            <span class="pill">Tahap 5</span>
            <h2>Penjana Konfigurasi, Perintah Deploy & Pautan Ujian</h2>
          </div>
        </div>
        <p style="margin:0;color:var(--muted);font-size:14px">Isi maklumat projek anda di bawah untuk menjana fail <code>frontend/js/firebase-config.js</code>, perintah terminal CLI, dan pautan ujian secara automatik.</p>

        <div class="form-grid">
          <label class="field">Project ID Firebase<input id="cfgProjectId" value="sistem-tempahan-baju-5a05a"></label>
          <label class="field">Web API Key<input id="cfgApiKey" value="AIzaSyA4aWR9omR4pdvPnHlvD1vNloiZdhKC1R4"></label>
          <label class="field">Messaging Sender ID<input id="cfgSenderId" value="707009610020"></label>
          <label class="field">Web App ID<input id="cfgAppId" value="1:707009610020:web:6a497b034d0a08565973b1"></label>
          <label class="field">Measurement ID (Pilihan)<input id="cfgMeasId" value="G-YDMS2LECKV"></label>
          <label class="field">Domain Hosting (Web App / Vercel / GitHub Pages)<input id="cfgHostUrl" value="https://sistem-tempahan-baju-5a05a.web.app"></label>
          <label class="field">SPREADSHEET_ID Google Sheets<input id="cfgSheetId" value="1S1VVxtvP77GmTyRv9yKhrYOzP5vBLxYcygI-5yKduNk"></label>
          <label class="field">URL Webhook GAS (/exec)<input id="cfgGasUrl" placeholder="https://script.google.com/macros/s/.../exec"></label>
          <label class="field">Token Rahsia Sync (SYNC_SECRET_TOKEN)<input id="cfgSyncToken" placeholder="Tekan Jana Token Rawak"></label>
        </div>

        <div class="btn-row" style="margin-top:12px">
          <button type="button" class="btn secondary" id="btnGenToken">Jana Token Rawak 32 Aksara</button>
          <button type="button" class="btn" id="btnCopyConfigJs">Salin Kod firebase-config.js</button>
          <button type="button" class="btn secondary" id="btnCopyCli">Salin Perintah Deploy & Migrasi</button>
          <a id="lnkPingGas" class="btn green" target="_blank" rel="noopener" style="display:none">Uji Sambungan GAS (?ping=1)</a>
          <a id="lnkOpenBuyer" class="btn secondary" target="_blank" rel="noopener">Buka Borang Pembeli</a>
          <a id="lnkOpenAdmin" class="btn secondary" target="_blank" rel="noopener">Buka Panel Admin</a>
        </div>

        <h3 style="margin-top:16px;font-size:15px">Pratinjau <code>frontend/js/firebase-config.js</code></h3>
        <pre class="code-box" id="outConfigJs"></pre>

        <h3 style="margin-top:14px;font-size:15px">Perintah Terminal (Bina Semula PWA, Migrasi & Deploy)</h3>
        <pre class="code-box" id="outCliCmds"></pre>
      </section>

      <!-- TAHAP 6: VERIFICATION & FAQ -->
      <section class="card" id="tahap6">
        <div class="card-head">
          <div>
            <span class="pill">Tahap 6</span>
            <h2>Senarai Semak Ujian & Penyelesaian Masalah (FAQ)</h2>
          </div>
        </div>
        <ul class="check-list" style="margin-bottom:16px">
          <li class="check-item"><input type="checkbox" id="chk_test_transfer"><label for="chk_test_transfer"><strong>Uji Pindahan Bank (pembeli awam tanpa log masuk):</strong> Hantar tempahan <code>UJIAN</code> dengan resit gambar (&gt;1 MB). Sahkan resit dimampatkan (800px JPEG), tersimpan tanpa ralat <code>storage/unauthorized</code>, dan butang <strong>Lihat resit</strong> berfungsi dalam Panel Admin.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_test_staff"><label for="chk_test_staff"><strong>Uji Staf Admin Bukan Utama:</strong> Log masuk sebagai staf biasa dan buka tab <strong>Sejarah & Undo</strong>. Pastikan tiada ralat <code>permission-denied</code>.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_test_p4"><label for="chk_test_p4"><strong>Uji Modul Fasa 4:</strong> Cuba cetak <strong>Resit Thermal (58/80mm)</strong>, buka <strong>Kwitansi PDF Ber-QR</strong>, imbas kod QR verifikasi, dan uji butang <strong>WhatsApp (wa.me)</strong>.</label></li>
          <li class="check-item"><input type="checkbox" id="chk_test_pwa"><label for="chk_test_pwa"><strong>Uji PWA & Cerminan Sheets:</strong> Pasang aplikasi melalui butang <em>Pasang Aplikasi</em> di telefon/Chrome, dan tekan <strong>Segerak Sheets</strong> dalam Panel Admin untuk memastikan tab <code>Mirror · Tempahan</code> dikemas kini.</label></li>
        </ul>

        <h3 style="margin-bottom:10px;font-size:17px">Penyelesaian Masalah Lazim (FAQ)</h3>
        <details class="faq">
          <summary>Ralat <code>storage/unauthorized</code> semasa pembeli muat naik resit pindahan bank</summary>
          <p>Pastikan anda sudah menerbitkan <code>storage.rules</code> terkini daripada Tahap 2, <code>settings/public_campaign.open</code> bernilai <code>true</code>, dan menggunakan versi terkini <code>frontend/js/firebase-db.js</code> yang tidak lagi memanggil <code>getDownloadURL()</code> daripada sisi pembeli awam.</p>
        </details>
        <details class="faq">
          <summary>Ralat <code>permission-denied</code> semasa staf membuka Panel Admin atau Jejak Audit</summary>
          <p>Sahkan dokumen <code>admins/&lt;emel-huruf-kecil&gt;</code> wujud dengan <code>active: true</code> dan aturan <code>firestore.rules</code> baharu telah diterbitkan. Versi baharu <code>listAdminAudit()</code> tidak lagi membaca koleksi <code>admins</code> bagi staf bukan utama.</p>
        </details>
        <details class="faq">
          <summary>Ralat <code>The query requires an index</code> pada senarai tempahan atau audit</summary>
          <p>Jalankan <code>firebase deploy --only firestore:indexes</code> daripada folder <code>firebase/</code> atau klik pautan terus penciptaan indeks yang muncul pada konsol pelayar (F12).</p>
        </details>
        <details class="faq">
          <summary>Google Sign-In gagal dengan ralat domain tidak dibenarkan (<code>auth/unauthorized-domain</code>)</summary>
          <p>Buka Firebase Console → <strong>Authentication → Settings → Authorized domains</strong> dan tambah domain hos anda (contoh: <code>*.web.app</code>, <code>*.vercel.app</code>, atau <code>*.github.io</code>).</p>
        </details>
        <details class="faq">
          <summary>Pencetak Thermal Bluetooth tidak dikesan oleh pelayar</summary>
          <p><strong>Web Bluetooth</strong> memerlukan Chrome/Edge pada Android atau Desktop melalui HTTPS. Untuk pencetak Bluetooth klasik (SPP) pada Android, gunakan butang <strong>RawBT Android</strong> selepas memasang aplikasi percuma <em>RawBT Print Service</em> dari Play Store, atau gunakan <strong>Cetak Pelayar (USB/PDF)</strong>.</p>
        </details>
        <details class="faq">
          <summary>Perubahan kod tidak kelihatan selepas deploy (Cache PWA)</summary>
          <p>Tekan <code>Ctrl + Shift + R</code> (Windows) atau <code>Cmd + Shift + R</code> (Mac), atau tutup dan buka semula aplikasi PWA. Service Worker menggunakan strategi <em>network-first</em> untuk HTML supaya kemas kini dimuat turun sebaik sahaja dalam talian.</p>
        </details>
      </section>
    </main>
  </div>

  <dialog class="copy-fallback" id="copyFallbackDlg">
    <h3 id="copyFallbackTitle" style="margin-bottom:8px">Salin Secara Manual (Ctrl+C / Cmd+C)</h3>
    <p style="margin:0 0 10px;font-size:13px;color:var(--muted)">Papan klip pelayar disekat. Teks sudah dipilih — tekan <strong>Ctrl+C</strong> (atau <strong>Cmd+C</strong>) untuk menyalin.</p>
    <textarea id="copyFallbackText" readonly></textarea>
    <div class="btn-row" style="margin-top:12px;justify-content:flex-end">
      <button type="button" class="btn" id="copyFallbackClose">Tutup</button>
    </div>
  </dialog>

  <div class="toast" id="toast" role="status" aria-live="polite"></div>

  <script>
    const STATION_FILES = ${embeddedStationJson};
    const STORAGE_KEY = 'dm_panduan_pasang_state_v2';

    function loadState() {
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); }
      catch { return {}; }
    }
    function saveState(state) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
      catch { /* abaikan */ }
    }

    let state = loadState();
    state.checks = state.checks || {};
    state.filesDone = state.filesDone || {};
    state.cfg = state.cfg || {};

    let toastTimer = null;
    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
    }

    async function copyText(text, label) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          showToast(label + ' disalin ke papan klip!');
          return;
        }
      } catch { /* jatuh ke dialog sandaran */ }
      const dlg = document.getElementById('copyFallbackDlg');
      const ta = document.getElementById('copyFallbackText');
      document.getElementById('copyFallbackTitle').textContent = 'Salin ' + label + ' (Ctrl+C)';
      ta.value = text;
      dlg.showModal();
      ta.focus();
      ta.select();
    }
    document.getElementById('copyFallbackClose').onclick = () => document.getElementById('copyFallbackDlg').close();

    function renderStation() {
      const grid = document.getElementById('stationGrid');
      const nextBox = document.getElementById('nextFileBox');
      const nextFile = STATION_FILES.find(f => !state.filesDone[f.id]);

      if (nextFile) {
        nextBox.innerHTML = '<div><strong style="color:var(--deep)">Berkas Seterusnya Untuk Disalin:</strong> <code>' + nextFile.name + '</code><div style="font-size:12px;color:var(--muted);margin-top:2px">' + nextFile.dest + '</div></div>' +
          '<button type="button" class="btn" id="btnQuickCopyNext">Salin Isi ' + nextFile.name + '</button>';
        document.getElementById('btnQuickCopyNext').onclick = () => copyText(nextFile.content, nextFile.name);
      } else {
        nextBox.innerHTML = '<div style="color:var(--green);font-weight:700">Semua ' + STATION_FILES.length + ' berkas backend dalam Stasiun Salin Kod telah ditandakan siap!</div>';
      }

      grid.innerHTML = '';
      for (const file of STATION_FILES) {
        const done = Boolean(state.filesDone[file.id]);
        const card = document.createElement('div');
        card.className = 'file-card' + (done ? ' done' : '');
        const lines = file.content.split(/\\r?\\n/).length;

        const top = document.createElement('div');
        top.className = 'file-top';
        const info = document.createElement('div');
        info.innerHTML = '<div class="file-name">' + file.name + ' <span style="font-weight:400;font-size:12px;color:var(--muted)">(' + lines + ' baris)</span></div>' +
          '<div class="file-dest">' + file.dest + '</div>';

        const chkWrap = document.createElement('label');
        chkWrap.style.cssText = 'display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700;cursor:pointer;color:' + (done ? 'var(--green)' : 'var(--muted)');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = done;
        chk.style.accentColor = 'var(--green)';
        chk.onchange = () => {
          state.filesDone[file.id] = chk.checked;
          saveState(state);
          renderStation();
          updateProgress();
        };
        chkWrap.append(chk, done ? 'Siap Disalin' : 'Tanda Siap');
        top.append(info, chkWrap);

        const desc = document.createElement('div');
        desc.className = 'file-desc';
        desc.textContent = file.desc;

        const row = document.createElement('div');
        row.className = 'btn-row';
        const bName = document.createElement('button');
        bName.type = 'button'; bName.className = 'btn secondary'; bName.textContent = 'Salin Nama';
        bName.onclick = () => copyText(file.name, 'Nama ' + file.name);

        const bBody = document.createElement('button');
        bBody.type = 'button'; bBody.className = 'btn'; bBody.textContent = 'Salin Isi Kod';
        bBody.onclick = () => copyText(file.content, file.name);

        const bPrev = document.createElement('button');
        bPrev.type = 'button'; bPrev.className = 'btn secondary'; bPrev.textContent = 'Pratinjau Kod';

        const pre = document.createElement('pre');
        pre.className = 'code-box';
        pre.hidden = true;
        pre.textContent = file.content;
        bPrev.onclick = () => {
          pre.hidden = !pre.hidden;
          bPrev.textContent = pre.hidden ? 'Pratinjau Kod' : 'Sembunyi Kod';
        };

        row.append(bName, bBody, bPrev);
        card.append(top, desc, row, pre);
        grid.append(card);
      }
    }

    function updateProgress() {
      const checkEls = [...document.querySelectorAll('.check-item input[type="checkbox"]')];
      let doneCount = 0;
      const totalCount = checkEls.length + STATION_FILES.length;

      checkEls.forEach(el => {
        el.checked = Boolean(state.checks[el.id]);
        el.closest('.check-item').classList.toggle('checked', el.checked);
        if (el.checked) doneCount++;
      });
      STATION_FILES.forEach(f => { if (state.filesDone[f.id]) doneCount++; });

      const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
      document.getElementById('progressFill').style.width = pct + '%';
      document.getElementById('progressText').textContent = doneCount + ' / ' + totalCount + ' langkah selesai (' + pct + '%)';

      const stageStatus = {
        tahap1: ['chk_fb_firestore','chk_fb_storage','chk_fb_auth','chk_fb_admin','chk_fb_apikey'].every(id => state.checks[id]),
        tahap2: STATION_FILES.every(f => state.filesDone[f.id]),
        tahap3: ['chk_mig_export','chk_mig_key','chk_mig_dryrun','chk_mig_live'].every(id => state.checks[id]),
        tahap4: ['chk_gas_props','chk_gas_deploy','chk_gas_admincfg'].every(id => state.checks[id]),
        tahap5: Boolean(state.cfg.cfgProjectId && state.cfg.cfgHostUrl),
        tahap6: ['chk_test_transfer','chk_test_staff','chk_test_p4','chk_test_pwa'].every(id => state.checks[id])
      };
      document.querySelectorAll('.rail-btn').forEach(btn => {
        btn.classList.toggle('is-done', Boolean(stageStatus[btn.dataset.jump]));
      });
    }

    document.querySelectorAll('.check-item input[type="checkbox"]').forEach(el => {
      el.addEventListener('change', () => {
        state.checks[el.id] = el.checked;
        saveState(state);
        updateProgress();
      });
    });

    document.querySelectorAll('.rail-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.rail-btn').forEach(b => b.removeAttribute('aria-current'));
        btn.setAttribute('aria-current', 'step');
        document.getElementById(btn.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    document.getElementById('btnResetProgress').onclick = () => {
      if (!confirm('Set semula semua tanda kemajuan pemasangan?')) return;
      state.checks = {};
      state.filesDone = {};
      saveState(state);
      renderStation();
      updateProgress();
      showToast('Kemajuan pemasangan telah diset semula.');
    };

    const cfgInputs = ['cfgProjectId','cfgApiKey','cfgSenderId','cfgAppId','cfgMeasId','cfgHostUrl','cfgSheetId','cfgGasUrl','cfgSyncToken'];
    cfgInputs.forEach(id => {
      const el = document.getElementById(id);
      if (state.cfg[id] !== undefined) el.value = state.cfg[id];
      el.addEventListener('input', () => {
        state.cfg[id] = el.value.trim();
        saveState(state);
        renderGeneratedOutputs();
        updateProgress();
      });
    });

    document.getElementById('btnGenToken').onclick = () => {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      const token = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
      const el = document.getElementById('cfgSyncToken');
      el.value = token;
      state.cfg.cfgSyncToken = token;
      saveState(state);
      renderGeneratedOutputs();
      copyText(token, 'Token Rahsia Sync');
    };

    function renderGeneratedOutputs() {
      const pid = document.getElementById('cfgProjectId').value.trim() || 'ISI_PROJECT_ID';
      const apiKey = document.getElementById('cfgApiKey').value.trim() || 'ISI_API_KEY';
      const senderId = document.getElementById('cfgSenderId').value.trim() || 'ISI_SENDER_ID';
      const appId = document.getElementById('cfgAppId').value.trim() || 'ISI_APP_ID';
      const measId = document.getElementById('cfgMeasId').value.trim();
      const hostUrl = (document.getElementById('cfgHostUrl').value.trim() || ('https://' + pid + '.web.app')).replace(/\\/+$/, '');
      const sheetId = document.getElementById('cfgSheetId').value.trim();
      const gasUrl = document.getElementById('cfgGasUrl').value.trim();
      const token = document.getElementById('cfgSyncToken').value.trim() || '<SYNC_SECRET_TOKEN_ANDA>';
      const legacySheet = sheetId ? 'https://docs.google.com/spreadsheets/d/' + sheetId + '/edit' : '';

      const configCode = [
        'export const firebaseConfig = {',
        "  apiKey: '" + apiKey + "',",
        "  authDomain: '" + pid + ".firebaseapp.com',",
        "  projectId: '" + pid + "',",
        "  storageBucket: '" + pid + ".firebasestorage.app',",
        "  messagingSenderId: '" + senderId + "',",
        "  appId: '" + appId + "'" + (measId ? ',' : ''),
        ...(measId ? ["  measurementId: '" + measId + "'"] : []),
        '};',
        '',
        'export const appOptions = {',
        "  orderPrefix: 'DM2',",
        '  orderSerialDigits: 6,',
        "  buyerUrl: './index.html',",
        "  adminUrl: './admin.html',",
        '  receiptMaxWidth: 800,',
        '  receiptJpegQuality: 0.6,',
        "  legacySheetUrl: '" + legacySheet + "',",
        "  legacyDriveUrl: 'https://drive.google.com/drive/folders/1MPqeZkdszJDcNqCjTCjOcz2S7zUlB1F_'",
        '};',
        '',
        'export function isFirebaseConfigured() {',
        '  return Boolean(',
        '    firebaseConfig.apiKey &&',
        '    firebaseConfig.projectId &&',
        "    !String(firebaseConfig.apiKey).startsWith('ISI_') &&",
        "    !String(firebaseConfig.projectId).startsWith('ISI_')",
        '  );',
        '}'
      ].join('\\n');

      const cliCode = [
        '# 1. Bina semula frontend PWA (index.html & admin.html) daripada apps-script/',
        'node frontend/build-frontend.mjs',
        '',
        '# 2. (Pilihan) Import data lama dari Google Sheets (uji --dry-run dahulu)',
        'cd firebase/migration',
        'npm install',
        'node import-to-firestore.mjs --service-account ./serviceAccountKey.json --file ./migrasi-tempahan-baju.json --dry-run',
        'node import-to-firestore.mjs --service-account ./serviceAccountKey.json --file ./migrasi-tempahan-baju.json',
        '',
        '# 3. Terbitkan Rules, Indeks & PWA ke Firebase Hosting (dari direktori akar projek)',
        'cd ../../',
        'npx -y firebase-tools@latest use ' + pid,
        'npx -y firebase-tools@latest deploy --only firestore:rules,firestore:indexes,storage,hosting --project ' + pid,
        '',
        '# Nota Script Properties untuk SheetsMirror.gs & NotifikasiWA.gs:',
        '# SPREADSHEET_ID    = ' + (sheetId || '<ID_GOOGLE_SHEET>'),
        '# SYNC_SECRET_TOKEN = ' + token
      ].join('\\n');

      document.getElementById('outConfigJs').textContent = configCode;
      document.getElementById('outCliCmds').textContent = cliCode;

      document.getElementById('lnkOpenBuyer').href = hostUrl + '/index.html';
      document.getElementById('lnkOpenAdmin').href = hostUrl + '/admin.html';
      const pingLink = document.getElementById('lnkPingGas');
      if (/^https:\\/\\/script\\.google\\.com\\/macros\\/s\\//.test(gasUrl)) {
        pingLink.href = gasUrl + (gasUrl.includes('?') ? '&' : '?') + 'ping=1';
        pingLink.style.display = 'inline-flex';
      } else {
        pingLink.style.display = 'none';
      }
    }

    document.getElementById('btnCopyConfigJs').onclick = () => copyText(document.getElementById('outConfigJs').textContent, 'firebase-config.js');
    document.getElementById('btnCopyCli').onclick = () => copyText(document.getElementById('outCliCmds').textContent, 'Perintah CLI');

    renderStation();
    renderGeneratedOutputs();
    updateProgress();
  </script>
</body>
</html>
`;

const outPath = path.join(repoRoot, 'Panduan_Pasang.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log('Dijana: Panduan_Pasang.html (' + Buffer.byteLength(html, 'utf8') + ' bait)');
