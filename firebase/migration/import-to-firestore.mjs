#!/usr/bin/env node
/**
 * Skrip Import Data Eksport Google Sheets ke Cloud Firestore (Idempoten).
 *
 * Ciri keselamatan:
 * - Tidak memadamkan atau mengubah data di Google Sheets / Google Drive.
 * - Menggunakan ID dokumen tepat supaya jika dijalankan semula, rekod tidak berganda.
 * - Menetapkan pembilang counters/orders_<campaignKey>.lastNumber selepas nombor
 *   tempahan terakhir supaya nombor baharu tidak bertindih.
 * - Menyokong mod --dry-run untuk semakan awal tanpa menulis ke Firestore.
 *
 * Penggunaan:
 *   cd firebase/migration
 *   npm install
 *   node import-to-firestore.mjs --service-account ./serviceAccountKey.json --file ./migrasi-tempahan-baju.json --dry-run
 *   node import-to-firestore.mjs --service-account ./serviceAccountKey.json --file ./migrasi-tempahan-baju.json
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

function parseArgs(argv) {
  const args = { dryRun: false, file: '', serviceAccount: '', lastNumber: null, bucket: '' };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') args.dryRun = true;
    else if (a === '--file') args.file = argv[++i] || '';
    else if (a === '--service-account') args.serviceAccount = argv[++i] || '';
    else if (a === '--last-number') args.lastNumber = Number(argv[++i]);
    else if (a === '--bucket') args.bucket = argv[++i] || '';
  }
  return args;
}

async function uploadBase64ToStorage(bucket, destPath, base64, contentType) {
  const token = crypto.randomUUID();
  const buffer = Buffer.from(base64, 'base64');
  const file = bucket.file(destPath);
  await file.save(buffer, {
    contentType,
    resumable: false,
    metadata: {
      contentType,
      metadata: { firebaseStorageDownloadTokens: token }
    }
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(destPath)}?alt=media&token=${token}`;
}

function parseMalaysiaTimestamp(str) {
  if (!str || typeof str !== 'string') return Timestamp.now();
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(str.trim());
  if (!match) return Timestamp.now();
  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6] || '00'}+08:00`;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? Timestamp.now() : Timestamp.fromMillis(ms);
}

async function commitBatched(db, operations) {
  const BATCH_LIMIT = 400;
  for (let i = 0; i < operations.length; i += BATCH_LIMIT) {
    const chunk = operations.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
    console.log(`  Disimpan kelompok ${i + 1}..${i + chunk.length} daripada ${operations.length}`);
  }
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.file || (!args.dryRun && !args.serviceAccount)) {
    console.error('Penggunaan:');
    console.error('  node import-to-firestore.mjs --service-account <serviceAccountKey.json> --file <eksport.json> [--last-number N] [--dry-run]');
    process.exit(1);
  }

  const data = JSON.parse(fs.readFileSync(path.resolve(args.file), 'utf8'));
  const campaignId = data.campaignId || '';
  const campKey = campaignId || 'divine_mercy';
  const orders = Array.isArray(data.orders) ? data.orders : [];
  const auditLogs = Array.isArray(data.auditLogs) ? data.auditLogs : [];
  const admins = Array.isArray(data.admins) ? data.admins : [];
  const targetLastNumber = Number.isInteger(args.lastNumber) && args.lastNumber >= 0
    ? args.lastNumber
    : Math.max(Number(data.suggestedLastNumber || 0), orders.length);

  console.log('=== Ringkasan Data Eksport ===');
  console.log(`Tarikh eksport   : ${data.exportedAt || '-'}`);
  console.log(`Kempen ID        : ${campaignId || '(lalai: divine_mercy)'}`);
  console.log(`Jumlah tempahan  : ${orders.length}`);
  console.log(`Jumlah audit log : ${auditLogs.length}`);
  console.log(`Jumlah pentadbir : ${admins.length}`);
  console.log(`Pembilang akhir  : ${targetLastNumber} (tempahan baharu bermula pada #${targetLastNumber + 1})`);

  if (args.dryRun) {
    console.log('\n[DRY-RUN] Semakan selesai. Tiada data ditulis ke Firestore.');
    return;
  }

  const serviceAccount = JSON.parse(fs.readFileSync(path.resolve(args.serviceAccount), 'utf8'));
  const bucketName = args.bucket || `${serviceAccount.project_id}.firebasestorage.app`;
  initializeApp({ credential: cert(serviceAccount), storageBucket: bucketName });
  const db = getFirestore();
  const bucket = getStorage().bucket(bucketName);

  const ops = [];

  // 1. Tetapan Kempen Awam + Muat Naik Gambar Mockup Sebenar ke Firebase Storage
  if (data.campaignSettings) {
    const cleanCampaign = { ...data.campaignSettings };
    const legacyDriveMockups = {};
    const validMockups = {};
    const mockupStoragePaths = {};

    if (cleanCampaign.mockupFiles && typeof cleanCampaign.mockupFiles === 'object') {
      for (const [slot, val] of Object.entries(cleanCampaign.mockupFiles)) {
        if (typeof val === 'string' && /^https:\/\//i.test(val.trim())) {
          validMockups[slot] = val.trim();
        } else if (val) {
          legacyDriveMockups[slot] = val;
        }
      }
    }

    if (data.mockupImages && typeof data.mockupImages === 'object') {
      for (const [slot, img] of Object.entries(data.mockupImages)) {
        if (!img?.base64) continue;
        const mime = img.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        const ext = mime === 'image/jpeg' ? 'jpg' : 'png';
        const destPath = `mockups/${campKey}/${slot}.${ext}`;
        console.log(`  Memuat naik mockup ${slot} ke ${destPath}…`);
        const url = await uploadBase64ToStorage(bucket, destPath, img.base64, mime);
        validMockups[slot] = url;
        mockupStoragePaths[slot] = destPath;
        cleanCampaign[`mockup_${slot}`] = url;
      }
    }

    cleanCampaign.mockupFiles = validMockups;
    if (Object.keys(mockupStoragePaths).length) cleanCampaign.mockupStoragePaths = mockupStoragePaths;
    if (Object.keys(legacyDriveMockups).length) cleanCampaign.legacyDriveMockupFiles = legacyDriveMockups;

    ops.push({
      ref: db.doc('settings/public_campaign'),
      data: { ...cleanCampaign, updatedAt: FieldValue.serverTimestamp() }
    });
  }

  // 2. Tetapan Bayaran (Bank & QR — naik taraf base64 QR ke Firebase Storage)
  if (data.paymentSettings) {
    const cleanPayment = { ...data.paymentSettings };
    const qrMatch = /^data:(image\/(?:jpeg|png));base64,(.+)$/i.exec(cleanPayment.qrImage || '');
    if (qrMatch) {
      const mime = qrMatch[1].toLowerCase();
      const ext = mime === 'image/png' ? 'png' : 'jpg';
      const destPath = `payment/qr.${ext}`;
      console.log(`  Memuat naik QR DuitNow ke ${destPath}…`);
      cleanPayment.qrImage = await uploadBase64ToStorage(bucket, destPath, qrMatch[2], mime);
    }
    ops.push({
      ref: db.doc('settings/payment'),
      data: { ...cleanPayment, updatedAt: FieldValue.serverTimestamp() }
    });
  }

  // 3. Butiran Pembekal
  if (data.supplierDetails) {
    ops.push({
      ref: db.doc(`supplier_details/${campKey}`),
      data: { ...data.supplierDetails, updatedAt: FieldValue.serverTimestamp() }
    });
  }

  // 4. Direktori Pentadbir & Keselamatan PIN
  for (const admin of admins) {
    if (!admin.email) continue;
    const email = admin.email.trim().toLowerCase();
    ops.push({
      ref: db.doc(`admins/${email}`),
      data: { ...admin, email, updatedAt: FieldValue.serverTimestamp() }
    });
  }
  if (data.adminSecurity) {
    const { masterPinSalt, masterPinHash, ...sharedSec } = data.adminSecurity;
    ops.push({
      ref: db.doc('admin_security/config'),
      data: { ...sharedSec, updatedAt: FieldValue.serverTimestamp() }
    });
    if (masterPinSalt || masterPinHash) {
      ops.push({
        ref: db.doc('admin_security/master'),
        data: {
          masterPinSalt: masterPinSalt || '',
          masterPinHash: masterPinHash || '',
          attempts: null,
          updatedAt: FieldValue.serverTimestamp()
        }
      });
    }
  }

  // 5. Rekod Tempahan (idempoten mengikut ID dokumen)
  for (const order of orders) {
    if (!order.id) continue;
    ops.push({
      ref: db.doc(`orders/${order.id}`),
      data: {
        ...order,
        campaignId,
        createdAt: parseMalaysiaTimestamp(order.timestamp || order.date),
        updatedAt: FieldValue.serverTimestamp()
      }
    });
  }

  // 6. Jejak Audit (idempoten mengikut eventId)
  for (const ev of auditLogs) {
    if (!ev.eventId) continue;
    ops.push({
      ref: db.doc(`audit_logs/${ev.eventId}`),
      data: {
        ...ev,
        campaignId,
        createdAt: parseMalaysiaTimestamp(ev.time)
      }
    });
  }

  console.log(`\nMenulis ${ops.length} dokumen ke Cloud Firestore…`);
  await commitBatched(db, ops);

  // 7. Tetapkan pembilang atomik tanpa menurunkan nilai sedia ada
  const counterRef = db.doc(`counters/orders_${campKey}`);
  const finalCounter = await db.runTransaction(async tx => {
    const snap = await tx.get(counterRef);
    const existing = snap.exists && Number.isInteger(snap.data().lastNumber) ? snap.data().lastNumber : 0;
    const nextVal = Math.max(existing, targetLastNumber);
    tx.set(counterRef, { lastNumber: nextVal, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return nextVal;
  });

  console.log(`\nImport selesai! Pembilang counters/orders_${campKey}.lastNumber = ${finalCounter}.`);
  console.log('Pautan resit Google Drive lama dikekalkan pada setiap rekod tempahan.');
}

main().catch(err => {
  console.error('Ralat import:', err);
  process.exit(1);
});
