/**
 * Modul Fasa 4 & Fasa 6 (TytusPROsheet) untuk Sistem Tempahan Baju Divine Mercy:
 * 1. Cetak Resit Thermal 58mm / 80mm (Web Bluetooth ESC/POS, RawBT Android, Dialog Cetak Pelayar, Muat Turun PNG)
 * 2. Kwitansi PDF Rasmi Ber-QR Verifikasi SHA-256 + Pengesahan Imbasan (?verify=...)
 * 3. Notifikasi WhatsApp Pantas (wa.me Malaysia 60... + Templat Ikut Status + Antrean Fonnte GAS)
 * 4. Panel Cerminan & Penyegerakan Firebase -> Google Sheets (Batch Sync + Sandaran JSON)
 */

const IS_ADMIN = document.documentElement.dataset.firebasePage === 'admin';
const IS_BUYER = document.documentElement.dataset.firebasePage === 'buyer';

const LOCAL_PREF_KEY = 'dm_phase4_printer_prefs';

const DEFAULT_MODULES = {
  thermalWidth: 58,
  thermalAutoCut: true,
  thermalHeaderNote: 'Chapel St. Dominic Tambulion',
  thermalFooterNote: 'Terima kasih atas sokongan anda. Simpan slip ini untuk tuntutan baju.',
  waTemplateBaharu: 'Shalom {nama}, tempahan baju {kempen} ({id}) sebanyak {helai} helai (RM {jumlah}) telah diterima dan sedang disemak oleh urusetia. Terima kasih!',
  waTemplatePending: 'Shalom {nama}, tempahan baju {kempen} ({id}) berstatus Pending. Sila lengkapkan bayaran/resit atau hubungi urusetia untuk pengesahan.',
  waTemplateDisahkan: 'Shalom {nama}, tempahan baju {kempen} ({id}) sebanyak {helai} helai (RM {jumlah}) telah DISAHKAN! Lokasi pengambilan: {lokasi}. Terima kasih!',
  waTemplateDitolak: 'Shalom {nama}, maaf tempahan {kempen} ({id}) tidak dapat disahkan buat masa ini. Sila hubungi urusetia untuk semakan lanjut.',
  waWebhookUrl: ''
};

let moduleCfg = { ...DEFAULT_MODULES };
let cachedAdminState = null;

function getApi() {
  return window.__DM_FIREBASE_API__ || null;
}

function readLocalPrefs() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_PREF_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeLocalPrefs(patch) {
  try {
    localStorage.setItem(LOCAL_PREF_KEY, JSON.stringify({ ...readLocalPrefs(), ...patch }));
  } catch { /* abaikan */ }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeMalaysiaPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = '60' + digits.slice(1);
  return digits;
}

async function computeVerificationCode(order) {
  const payload = [
    order.orderRef || order.id || '',
    order.date || order.timestamp || '',
    order.total || ((order.totalAmountCents || 0) / 100).toFixed(2),
    order.name || order.fullName || ''
  ].join('|');
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('DM-VERIFY-V1|' + payload));
    const hex = [...new Uint8Array(buf)].slice(0, 4).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return 'VER-' + hex;
  } catch {
    return 'VER-DM2';
  }
}

async function buildVerifyUrl(order) {
  const code = await computeVerificationCode(order);
  const base = new URL('./index.html', window.location.href);
  const totalStr = typeof order.total === 'string' && order.total
    ? order.total
    : ((Number(order.totalAmountCents || 0)) / 100).toFixed(2);
  base.searchParams.set('verify', JSON.stringify({
    id: order.orderRef || order.id || '',
    n: order.name || order.fullName || '',
    t: totalStr,
    p: order.totalPieces || (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0),
    d: order.date || order.timestamp || '',
    s: order.status || 'Baharu',
    c: code
  }));
  return { url: base.href, code };
}

function generateQrDataUrl(text, cellSize = 4) {
  try {
    if (typeof window.qrcode === 'function') {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createDataURL(cellSize, 2);
    }
  } catch (err) {
    console.warn('[QR] Gagal menjana QR:', err);
  }
  return '';
}

function getActiveCampaignInfo() {
  if (IS_ADMIN) {
    const st = cachedAdminState || (typeof window.__DM_GET_ADMIN_STATE__ === 'function' ? window.__DM_GET_ADMIN_STATE__() : null);
    return {
      title: st?.branding?.title || document.title || 'Tempahan Baju Divine Mercy',
      org: st?.branding?.footerOrganization || moduleCfg.thermalHeaderNote || 'Paroki Divine Mercy Kota Belud',
      pickup: st?.pickup || 'Foyer Gereja St. Edmund Kota Belud'
    };
  }
  return {
    title: document.getElementById('slipCampaignTitle')?.textContent?.trim() || document.title || 'Tempahan Baju Divine Mercy',
    org: document.getElementById('public-footerOrganization')?.textContent?.trim() || 'Paroki Divine Mercy Kota Belud',
    pickup: document.getElementById('pickupLocation')?.value?.trim() || 'Foyer Gereja St. Edmund Kota Belud'
  };
}

// ============================================================================
// 1. Enjin Resit Thermal 58mm / 80mm (Preview, ESC/POS, RawBT, Browser Print)
// ============================================================================

function padLine(left, right, cols) {
  const l = String(left || '');
  const r = String(right || '');
  const space = Math.max(1, cols - l.length - r.length);
  if (l.length + r.length + 1 > cols) {
    const cut = Math.max(4, cols - r.length - 1);
    return l.slice(0, cut) + ' ' + r;
  }
  return l + ' '.repeat(space) + r;
}

function centerLine(text, cols) {
  const clean = String(text || '').trim();
  if (clean.length >= cols) return clean.slice(0, cols);
  const pad = Math.floor((cols - clean.length) / 2);
  return ' '.repeat(pad) + clean;
}

function buildThermalLines(order, widthMm, verifyCode) {
  const cols = widthMm === 80 ? 48 : 32;
  const info = getActiveCampaignInfo();
  const sep = '-'.repeat(cols);
  const dbl = '='.repeat(cols);
  const totalStr = typeof order.total === 'string' && order.total
    ? order.total
    : ((Number(order.totalAmountCents || 0)) / 100).toFixed(2);
  const pieces = order.totalPieces || (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
  const methodLabel = order.paymentMethod === 'TRANSFER' ? 'Pindahan Bank' : order.paymentMethod === 'CASH' ? 'Tunai (PIC)' : '-';

  const lines = [
    centerLine(info.org.toUpperCase(), cols),
    centerLine(info.title, cols),
    dbl,
    padLine('NO SLIP', order.orderRef || order.id || '-', cols),
    padLine('TARIKH', (order.date || order.timestamp || '-').slice(0, 16), cols),
    padLine('STATUS', (order.status || 'Baharu').toUpperCase(), cols),
    sep,
    'PEMBELI : ' + (order.name || order.fullName || '-'),
    'TELEFON : ' + (order.phone || '-'),
    'ZON     : ' + (order.zone || order.parishZone || '-'),
    ...(order.church ? ['GEREJA  : ' + order.church] : []),
    sep,
    padLine('ITEM TEMPAHAN', 'QTY', cols)
  ];

  for (const it of order.items || []) {
    const desc = `${it.size || '-'} ${it.type || ''}`.trim();
    lines.push(padLine(desc, `${it.quantity}x`, cols));
    if (it.subtotal) {
      lines.push(padLine(`  @ RM ${(it.unitPrice / 100).toFixed(2)}`, `RM ${(it.subtotal / 100).toFixed(2)}`, cols));
    }
  }

  lines.push(
    sep,
    padLine('JUMLAH HELAI', `${pieces} helai`, cols),
    padLine('KAEDAH BAYAR', methodLabel, cols),
    ...(order.paymentReference ? [padLine('RUJUKAN', order.paymentReference, cols)] : []),
    dbl,
    padLine('JUMLAH BAYARAN', `RM ${totalStr}`, cols),
    dbl,
    centerLine(`KOD SAH: ${verifyCode}`, cols),
    centerLine(moduleCfg.thermalFooterNote || 'Terima kasih!', cols)
  );
  return lines;
}

function buildEscPosBytes(lines, autoCut) {
  const enc = new TextEncoder();
  const chunks = [
    new Uint8Array([0x1b, 0x40]),       // ESC @ (Init printer)
    new Uint8Array([0x1b, 0x61, 0x00]), // Left align (pre-formatted columns)
    enc.encode(lines.join('\n') + '\n\n\n')
  ];
  if (autoCut) {
    chunks.push(new Uint8Array([0x1d, 0x56, 0x41, 0x03])); // GS V A 3 (Partial cut)
  }
  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

async function printViaWebBluetooth(escPosBytes) {
  if (!navigator.bluetooth) {
    throw new Error('Pelayar ini tidak menyokong Web Bluetooth. Gunakan RawBT Android atau Cetak Pelayar.');
  }
  const device = await navigator.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      '000018f0-0000-1000-8000-00805f9b34fb',
      '0000ff00-0000-1000-8000-00805f9b34fb',
      '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2'
    ]
  });
  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  let writable = null;
  for (const svc of services) {
    const chars = await svc.getCharacteristics().catch(() => []);
    writable = chars.find(c => c.properties.write || c.properties.writeWithoutResponse);
    if (writable) break;
  }
  if (!writable) throw new Error('Ciri penulisan pencetak ESC/POS tidak ditemui pada peranti Bluetooth ini.');

  const MTU = 180;
  for (let i = 0; i < escPosBytes.length; i += MTU) {
    const slice = escPosBytes.subarray(i, i + MTU);
    if (writable.properties.writeWithoutResponse) await writable.writeValueWithoutResponse(slice);
    else await writable.writeValue(slice);
    await new Promise(r => setTimeout(r, 25));
  }
}

function printViaRawBT(escPosBytes) {
  const b64 = bytesToBase64(escPosBytes);
  window.location.href = `rawbt:base64,${b64}`;
}

function printThermalInBrowser(lines, widthMm, qrDataUrl, verifyCode) {
  const win = window.open('', '_blank', 'width=420,height=680');
  if (!win) {
    alert('Benarkan pop-up pelayar untuk mencetak resit thermal.');
    return;
  }
  const pageMm = widthMm === 80 ? '80mm' : '58mm';
  win.document.write(`<!doctype html><html lang="ms"><head><meta charset="utf-8"><title>Cetak Resit Thermal</title>
  <style>
    @page { size: ${pageMm} auto; margin: 2mm; }
    body { margin: 0; padding: 4mm 2mm; width: ${pageMm}; font: 11px/1.35 'Courier New', monospace; color: #000; background: #fff; }
    pre { margin: 0; white-space: pre-wrap; word-break: break-word; font: inherit; }
    .qr { text-align: center; margin-top: 6px; }
    .qr img { width: 112px; height: 112px; }
    .qr small { display: block; font-size: 9px; margin-top: 2px; }
  </style></head><body>
  <pre>${escapeHtml(lines.join('\n'))}</pre>
  ${qrDataUrl ? `<div class="qr"><img src="${qrDataUrl}" alt="QR Sah"><small>Imbas QR · ${escapeHtml(verifyCode)}</small></div>` : ''}
  <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 180); };</script>
  </body></html>`);
  win.document.close();
}

function downloadThermalPng(lines, widthMm, qrDataUrl, orderRef) {
  const pxW = widthMm === 80 ? 520 : 380;
  const lineH = 20;
  const qrH = qrDataUrl ? 150 : 20;
  const pxH = 44 + lines.length * lineH + qrH;
  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, pxW, pxH);
  ctx.fillStyle = '#111111';
  ctx.font = '14px "Courier New", monospace';
  lines.forEach((line, idx) => {
    ctx.fillText(line, 16, 30 + idx * lineH);
  });

  const finish = () => {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `resit-thermal-${orderRef || 'tempahan'}.png`;
    a.click();
  };

  if (qrDataUrl) {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, Math.round((pxW - 120) / 2), 36 + lines.length * lineH, 120, 120);
      finish();
    };
    img.onerror = finish;
    img.src = qrDataUrl;
  } else {
    finish();
  }
}

// ============================================================================
// 2. Kwitansi PDF Rasmi Ber-QR Verifikasi
// ============================================================================

async function openOfficialPdfReceipt(order) {
  const info = getActiveCampaignInfo();
  const { url: verifyUrl, code: verifyCode } = await buildVerifyUrl(order);
  const qrImg = generateQrDataUrl(verifyUrl, 4);
  const totalStr = typeof order.total === 'string' && order.total
    ? order.total
    : ((Number(order.totalAmountCents || 0)) / 100).toFixed(2);
  const pieces = order.totalPieces || (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
  const methodLabel = order.paymentMethod === 'TRANSFER' ? 'Pindahan Bank / DuitNow' : order.paymentMethod === 'CASH' ? 'Tunai (Cash to PIC)' : 'Belum Direkodkan';

  const rowsHtml = (order.items || []).map((it, idx) => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #e6ded4">${idx + 1}</td>
      <td style="padding:8px;border-bottom:1px solid #e6ded4"><strong>${escapeHtml(it.type || '')}</strong></td>
      <td style="padding:8px;border-bottom:1px solid #e6ded4;text-align:center">${escapeHtml(it.size || '-')}</td>
      <td style="padding:8px;border-bottom:1px solid #e6ded4;text-align:center">${Number(it.quantity || 0)}</td>
      <td style="padding:8px;border-bottom:1px solid #e6ded4;text-align:right">${it.subtotal ? 'RM ' + (it.subtotal / 100).toFixed(2) : '-'}</td>
    </tr>`).join('');

  const win = window.open('', '_blank', 'width=820,height=920');
  if (!win) {
    alert('Benarkan pop-up pelayar untuk membuka & menyimpan Kwitansi PDF.');
    return;
  }
  win.document.write(`<!doctype html><html lang="ms"><head><meta charset="utf-8">
  <title>Kwitansi Rasmi ${escapeHtml(order.orderRef || order.id)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; color: #251d1c; background: #faf7f2; margin: 0; padding: 20px; }
    .sheet { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e6ded4; border-radius: 14px; overflow: hidden; box-shadow: 0 10px 30px rgba(77,2,17,.08); }
    .head { background: #18181B; color: #FFFFFF; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; gap: 16px; border-top: 6px solid #E62200; }
    .head h1 { margin: 0; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-size: 20px; font-weight: 800; letter-spacing: -.01em; }
    .head p { margin: 4px 0 0; font-size: 13px; color: #E4E4E7; }
    .badge { display: inline-block; background: #DCFCE7; color: #14532D; font-weight: 700; font-size: 12px; padding: 5px 12px; border-radius: 999px; }
    .body { padding: 24px 28px; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; background: #F8F9FA; border: 1px solid #E4E6EB; border-radius: 12px; padding: 14px 16px; font-size: 13px; margin-bottom: 20px; }
    .meta div span { display: block; font-size: 11px; color: #5B6170; text-transform: uppercase; letter-spacing: .04em; }
    .meta div strong { font-size: 14px; color: #18181B; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 18px; }
    th { background: #F5F6F8; color: #5B6170; text-align: left; padding: 9px 8px; font-size: 12px; text-transform: uppercase; }
    .summary { display: flex; justify-content: space-between; align-items: center; gap: 20px; border-top: 2px dashed #E4E6EB; padding-top: 16px; }
    .qr-box { display: flex; align-items: center; gap: 12px; }
    .qr-box img { width: 96px; height: 96px; border: 1px solid #E4E6EB; padding: 4px; border-radius: 10px; background: #fff; }
    .total-box { text-align: right; }
    .total-box .amt { font-size: 26px; font-weight: 800; color: #E62200; font-family: 'Plus Jakarta Sans', system-ui, sans-serif; font-variant-numeric: tabular-nums; }
    .foot { background: #F8F9FA; border-top: 1px solid #E4E6EB; padding: 12px 28px; font-size: 11px; color: #5B6170; display: flex; justify-content: space-between; }
    .toolbar { max-width: 720px; margin: 0 auto 14px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { background: #E62200; color: #fff; border: 0; padding: 10px 18px; border-radius: 999px; font-weight: 700; cursor: pointer; font-size: 13px; }
    @media print { body { background: #fff; padding: 0; } .toolbar { display: none; } .sheet { box-shadow: none; border: 1px solid #ccc; } }
  </style></head><body>
  <div class="toolbar"><button class="btn" onclick="window.print()">Cetak / Simpan sebagai PDF</button></div>
  <div class="sheet">
    <div class="head">
      <div>
        <h1>KWITANSI / SLIP TEMPAHAN RASMI</h1>
        <p>${escapeHtml(info.org)} · ${escapeHtml(info.title)}</p>
      </div>
      <span class="badge">${escapeHtml((order.status || 'Baharu').toUpperCase())}</span>
    </div>
    <div class="body">
      <div class="meta">
        <div><span>No. Rujukan Tempahan</span><strong>${escapeHtml(order.orderRef || order.id)}</strong></div>
        <div><span>Tarikh & Masa</span><strong>${escapeHtml(order.date || order.timestamp || '-')}</strong></div>
        <div><span>Nama Pembeli</span><strong>${escapeHtml(order.name || order.fullName || '-')}</strong></div>
        <div><span>No. Telefon</span><strong>${escapeHtml(order.phone || '-')}</strong></div>
        <div><span>Zon / Gereja</span><strong>${escapeHtml([order.zone, order.parish, order.church].filter(Boolean).join(' · ') || order.parishZone || '-')}</strong></div>
        <div><span>Kaedah Pembayaran</span><strong>${escapeHtml(methodLabel)}${order.paymentReference ? ' (' + escapeHtml(order.paymentReference) + ')' : ''}</strong></div>
      </div>
      <table>
        <thead><tr><th>#</th><th>Jenis Baju</th><th style="text-align:center">Saiz</th><th style="text-align:center">Kuantiti</th><th style="text-align:right">Jumlah</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div class="summary">
        <div class="qr-box">
          ${qrImg ? `<img src="${qrImg}" alt="QR Verifikasi">` : ''}
          <div style="font-size:11px;color:#665353;max-width:260px">
            <strong style="color:#4D0211;display:block;font-size:12px">Kod Verifikasi: ${escapeHtml(verifyCode)}</strong>
            Imbas kod QR ini untuk mengesahkan maklumat slip tempahan rasmi paroki.
          </div>
        </div>
        <div class="total-box">
          <div style="font-size:12px;color:#665353">Jumlah Kuantiti: <strong>${pieces} Helai</strong></div>
          <div class="amt">RM ${escapeHtml(totalStr)}</div>
        </div>
      </div>
    </div>
    <div class="foot">
      <span>Lokasi Pengambilan: ${escapeHtml(info.pickup)}</span>
      <span>Dijana oleh Sistem Tempahan Baju Divine Mercy</span>
    </div>
  </div></body></html>`);
  win.document.close();
}

// ============================================================================
// 3. Notifikasi WhatsApp (wa.me + Templat Pintar + Antrean Fonnte GAS)
// ============================================================================

function formatWaMessage(order) {
  const info = getActiveCampaignInfo();
  const status = order.status || 'Baharu';
  const map = {
    Baharu: moduleCfg.waTemplateBaharu,
    Pending: moduleCfg.waTemplatePending,
    Disahkan: moduleCfg.waTemplateDisahkan,
    Ditolak: moduleCfg.waTemplateDitolak
  };
  const tpl = map[status] || DEFAULT_MODULES.waTemplateBaharu;
  const totalStr = typeof order.total === 'string' && order.total
    ? order.total
    : ((Number(order.totalAmountCents || 0)) / 100).toFixed(2);
  const pieces = order.totalPieces || (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);

  return tpl
    .replace(/\{nama\}/g, order.name || order.fullName || 'Pembeli')
    .replace(/\{id\}/g, order.orderRef || order.id || '')
    .replace(/\{kempen\}/g, info.title)
    .replace(/\{helai\}/g, String(pieces))
    .replace(/\{jumlah\}/g, totalStr)
    .replace(/\{status\}/g, status)
    .replace(/\{lokasi\}/g, info.pickup);
}

function buildBuyerSlipWaText(order) {
  const info = getActiveCampaignInfo();
  const totalStr = typeof order.total === 'string' && order.total
    ? order.total
    : ((Number(order.totalAmountCents || 0)) / 100).toFixed(2);
  const itemsText = (order.items || []).map(it => `- ${it.quantity}x ${it.size} (${it.type || ''})`).join('\n');
  return [
    `*SLIP TEMPAHAN ${info.title.toUpperCase()}*`,
    `No. Rujukan: ${order.orderRef || order.id}`,
    `Nama: ${order.name || order.fullName}`,
    `Telefon: ${order.phone}`,
    `Zon: ${order.parishZone || [order.zone, order.parish, order.church].filter(Boolean).join(' · ')}`,
    `Item:\n${itemsText}`,
    `Jumlah: *RM ${totalStr}* (${order.totalPieces} helai)`,
    `Tarikh: ${order.timestamp || order.date || ''}`
  ].join('\n');
}

// ============================================================================
// 4. Dialog Pratinjau Thermal & Tindakan Pesanan (Guna Bersama Pembeli & Admin)
// ============================================================================

function ensureModalStyles() {
  if (document.getElementById('dmPhase4Styles')) return;
  const style = document.createElement('style');
  style.id = 'dmPhase4Styles';
  style.textContent = `
    dialog.dm-p4-dialog { border: 1px solid #E4E6EB; border-radius: 20px; padding: 0; max-width: 560px; width: calc(100% - 24px); background: #FFFFFF; color: #18181B; font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif; }
    dialog.dm-p4-dialog::backdrop { background: rgba(24,24,27,.45); }
    .dm-p4-head { background: #FFFFFF; color: #18181B; padding: 16px 20px; display: flex; justify-content: space-between; align-items: center; gap: 10px; border-bottom: 1px solid #E4E6EB; border-top: 4px solid #E62200; }
    .dm-p4-head h3 { margin: 0; font-size: 16px; font-weight: 700; }
    .dm-p4-close { background: #F5F6F8; color: #18181B; border: 1px solid #E4E6EB; border-radius: 999px; padding: 5px 12px; cursor: pointer; font-weight: 600; font-size: 12px; }
    .dm-p4-body { padding: 18px 20px; max-height: 76vh; overflow-y: auto; display: grid; gap: 14px; }
    .dm-p4-tabs { display: flex; gap: 6px; flex-wrap: wrap; background: #F5F6F8; border: 1px solid #E4E6EB; border-radius: 999px; padding: 4px; }
    .dm-p4-tab { background: transparent; color: #5B6170; border: 0; border-radius: 999px; padding: 6px 13px; font-size: 13px; font-weight: 600; cursor: pointer; }
    .dm-p4-tab[aria-selected="true"] { background: #18181B; color: #FFFFFF; }
    .dm-p4-preview { background: #F5F6F8; border: 1px dashed #8C93A3; border-radius: 12px; padding: 12px; overflow-x: auto; text-align: center; }
    .dm-p4-paper { display: inline-block; text-align: left; background: #FFFFFF; color: #18181B; padding: 12px; border-radius: 6px; border: 1px solid #E4E6EB; font: 11px/1.38 'Red Hat Mono', 'Courier New', monospace; white-space: pre; }
    .dm-p4-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .dm-p4-btn { background: #E62200; color: #FFFFFF; border: 1px solid #E62200; border-radius: 999px; padding: 8px 15px; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; gap: 5px; }
    .dm-p4-btn:hover { background: #B81900; border-color: #B81900; }
    .dm-p4-btn.secondary { background: #F5F6F8; color: #18181B; border-color: #E4E6EB; }
    .dm-p4-btn.secondary:hover { background: #ECEEF2; }
    .dm-p4-btn.wa { background: #15803D; border-color: #15803D; color: #FFFFFF; }
    .dm-p4-btn.wa:hover { background: #14532D; }
    .dm-p4-field { display: grid; gap: 4px; font-size: 13px; font-weight: 600; color: #18181B; }
    .dm-p4-field input, .dm-p4-field textarea, .dm-p4-field select { width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid #E4E6EB; border-radius: 12px; font: inherit; font-weight: 400; background: #F8F9FA; color: #18181B; }
    .dm-p4-status { font-size: 12px; color: #5B6170; min-height: 16px; }
    .dm-p4-status.err { color: #BA1A1A; font-weight: 600; }
    .dm-p4-status.ok { color: #15803D; font-weight: 600; }
  `;
  document.head.appendChild(style);
}

async function openThermalAndWaModal(order, defaultTab = 'thermal') {
  ensureModalStyles();
  let dlg = document.getElementById('dmPhase4OrderDialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'dmPhase4OrderDialog';
    dlg.className = 'dm-p4-dialog';
    document.body.appendChild(dlg);
  }

  const prefs = readLocalPrefs();
  let widthMm = prefs.thermalWidth || moduleCfg.thermalWidth || 58;
  let autoCut = prefs.thermalAutoCut !== undefined ? prefs.thermalAutoCut : moduleCfg.thermalAutoCut;
  const { url: verifyUrl, code: verifyCode } = await buildVerifyUrl(order);
  const qrDataUrl = generateQrDataUrl(verifyUrl, 3);
  const defaultWaMsg = IS_ADMIN ? formatWaMessage(order) : buildBuyerSlipWaText(order);
  const waPhone = normalizeMalaysiaPhone(order.phone);

  dlg.innerHTML = `
    <div class="dm-p4-head">
      <h3>Resit Thermal, PDF QR & WhatsApp · ${escapeHtml(order.orderRef || order.id)}</h3>
      <button type="button" class="dm-p4-close" id="dmP4Close">Tutup</button>
    </div>
    <div class="dm-p4-body">
      <div class="dm-p4-tabs" role="tablist">
        <button type="button" class="dm-p4-tab" data-tab="thermal" aria-selected="${defaultTab === 'thermal'}">Resit Thermal (58/80mm)</button>
        <button type="button" class="dm-p4-tab" data-tab="pdf" aria-selected="${defaultTab === 'pdf'}">Kwitansi PDF Ber-QR</button>
        <button type="button" class="dm-p4-tab" data-tab="wa" aria-selected="${defaultTab === 'wa'}">Notifikasi WhatsApp</button>
      </div>

      <div id="dmP4PaneThermal" ${defaultTab !== 'thermal' ? 'hidden' : ''}>
        <div class="dm-p4-row" style="margin-bottom:10px;justify-content:space-between">
          <div class="dm-p4-row">
            <label style="font-size:12px;font-weight:600">Saiz Kertas:
              <select id="dmP4Width" style="padding:4px 8px;border-radius:6px;border:1px solid #d9cbba">
                <option value="58" ${widthMm === 58 ? 'selected' : ''}>58 mm (32 lajur)</option>
                <option value="80" ${widthMm === 80 ? 'selected' : ''}>80 mm (48 lajur)</option>
              </select>
            </label>
            <label style="font-size:12px;display:inline-flex;align-items:center;gap:4px">
              <input type="checkbox" id="dmP4Cut" ${autoCut ? 'checked' : ''}> Potong automatik
            </label>
          </div>
          <span style="font-size:11px;color:#665353">Kod: <strong>${escapeHtml(verifyCode)}</strong></span>
        </div>
        <div class="dm-p4-preview">
          <div id="dmP4Paper" class="dm-p4-paper"></div>
          ${qrDataUrl ? `<div style="margin-top:8px"><img src="${qrDataUrl}" alt="QR Verifikasi" style="width:92px;height:92px;border:1px solid #e6ded4;background:#fff;padding:4px;border-radius:6px"></div>` : ''}
        </div>
        <div class="dm-p4-row" style="margin-top:12px">
          <button type="button" class="dm-p4-btn" id="dmP4PrintBrowser">Cetak Pelayar (USB/PDF)</button>
          <button type="button" class="dm-p4-btn secondary" id="dmP4PrintBt">Bluetooth ESC/POS</button>
          <button type="button" class="dm-p4-btn secondary" id="dmP4PrintRawBt">RawBT Android</button>
          <button type="button" class="dm-p4-btn secondary" id="dmP4SavePng">Muat Turun PNG</button>
        </div>
        <p id="dmP4ThermalStatus" class="dm-p4-status" style="margin:8px 0 0"></p>
      </div>

      <div id="dmP4PanePdf" ${defaultTab !== 'pdf' ? 'hidden' : ''}>
        <p style="font-size:13px;color:#665353;margin:0 0 12px">
          Kwitansi PDF rasmi paroki bersaiz A4 lengkap dengan senarai varian baju, status terkini, dan <strong>Kod QR Verifikasi (${escapeHtml(verifyCode)})</strong>.
        </p>
        <div class="dm-p4-row">
          <button type="button" class="dm-p4-btn" id="dmP4OpenPdf">Buka & Simpan Kwitansi PDF</button>
          <button type="button" class="dm-p4-btn secondary" id="dmP4CopyVerifyLink">Salin Pautan Pengesahan QR</button>
        </div>
        <p id="dmP4PdfStatus" class="dm-p4-status" style="margin:8px 0 0"></p>
      </div>

      <div id="dmP4PaneWa" ${defaultTab !== 'wa' ? 'hidden' : ''}>
        <label class="dm-p4-field">
          <span>Nombor WhatsApp (${escapeHtml(waPhone || 'Tiada nombor sah')})</span>
          <input id="dmP4WaPhone" type="tel" value="${escapeHtml(waPhone)}" placeholder="601xxxxxxxx">
        </label>
        <label class="dm-p4-field" style="margin-top:10px">
          <span>Teks Mesej WhatsApp</span>
          <textarea id="dmP4WaText" rows="5">${escapeHtml(defaultWaMsg)}</textarea>
        </label>
        <div class="dm-p4-row" style="margin-top:12px">
          <button type="button" class="dm-p4-btn wa" id="dmP4SendWaDirect">Buka WhatsApp (wa.me)</button>
          ${IS_ADMIN ? `<button type="button" class="dm-p4-btn secondary" id="dmP4SendWaQueue">Hantar via Antrean Fonnte GAS</button>` : ''}
        </div>
        <p id="dmP4WaStatus" class="dm-p4-status" style="margin:8px 0 0"></p>
      </div>
    </div>
  `;

  const renderPaper = () => {
    const lines = buildThermalLines(order, widthMm, verifyCode);
    dlg.querySelector('#dmP4Paper').textContent = lines.join('\n');
    return lines;
  };
  let currentLines = renderPaper();

  dlg.querySelector('#dmP4Close').onclick = () => dlg.close();
  dlg.querySelectorAll('.dm-p4-tab').forEach(btn => {
    btn.onclick = () => {
      const target = btn.dataset.tab;
      dlg.querySelectorAll('.dm-p4-tab').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      dlg.querySelector('#dmP4PaneThermal').hidden = target !== 'thermal';
      dlg.querySelector('#dmP4PanePdf').hidden = target !== 'pdf';
      dlg.querySelector('#dmP4PaneWa').hidden = target !== 'wa';
    };
  });

  dlg.querySelector('#dmP4Width').onchange = e => {
    widthMm = Number(e.target.value) === 80 ? 80 : 58;
    writeLocalPrefs({ thermalWidth: widthMm });
    currentLines = renderPaper();
  };
  dlg.querySelector('#dmP4Cut').onchange = e => {
    autoCut = Boolean(e.target.checked);
    writeLocalPrefs({ thermalAutoCut: autoCut });
  };

  const tStatus = dlg.querySelector('#dmP4ThermalStatus');
  dlg.querySelector('#dmP4PrintBrowser').onclick = () => {
    printThermalInBrowser(currentLines, widthMm, qrDataUrl, verifyCode);
  };
  dlg.querySelector('#dmP4PrintBt').onclick = async () => {
    tStatus.className = 'dm-p4-status';
    tStatus.textContent = 'Menyambung pencetak Bluetooth ESC/POS…';
    try {
      await printViaWebBluetooth(buildEscPosBytes(currentLines, autoCut));
      tStatus.className = 'dm-p4-status ok';
      tStatus.textContent = 'Resit berjaya dihantar ke pencetak Bluetooth.';
    } catch (err) {
      tStatus.className = 'dm-p4-status err';
      tStatus.textContent = err.message || 'Gagal mencetak via Bluetooth.';
    }
  };
  dlg.querySelector('#dmP4PrintRawBt').onclick = () => {
    printViaRawBT(buildEscPosBytes(currentLines, autoCut));
    tStatus.className = 'dm-p4-status ok';
    tStatus.textContent = 'Arahan cetak dihantar ke aplikasi RawBT Android.';
  };
  dlg.querySelector('#dmP4SavePng').onclick = () => {
    downloadThermalPng(currentLines, widthMm, qrDataUrl, order.orderRef || order.id);
    tStatus.className = 'dm-p4-status ok';
    tStatus.textContent = 'Imej resit PNG dimuat turun.';
  };

  dlg.querySelector('#dmP4OpenPdf').onclick = () => openOfficialPdfReceipt(order);
  dlg.querySelector('#dmP4CopyVerifyLink').onclick = async () => {
    const pStatus = dlg.querySelector('#dmP4PdfStatus');
    try {
      await navigator.clipboard.writeText(verifyUrl);
      pStatus.className = 'dm-p4-status ok';
      pStatus.textContent = 'Pautan verifikasi QR disalin ke papan klip.';
    } catch {
      pStatus.className = 'dm-p4-status';
      pStatus.textContent = verifyUrl;
    }
  };

  const wStatus = dlg.querySelector('#dmP4WaStatus');
  dlg.querySelector('#dmP4SendWaDirect').onclick = () => {
    const phone = normalizeMalaysiaPhone(dlg.querySelector('#dmP4WaPhone').value);
    const text = dlg.querySelector('#dmP4WaText').value.trim();
    if (!phone) {
      wStatus.className = 'dm-p4-status err';
      wStatus.textContent = 'Masukkan nombor WhatsApp yang sah dahulu.';
      return;
    }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    wStatus.className = 'dm-p4-status ok';
    wStatus.textContent = 'WhatsApp dibuka dalam tab baharu.';
  };

  const queueBtn = dlg.querySelector('#dmP4SendWaQueue');
  if (queueBtn) {
    queueBtn.onclick = async () => {
      const api = getApi();
      const phone = normalizeMalaysiaPhone(dlg.querySelector('#dmP4WaPhone').value);
      const message = dlg.querySelector('#dmP4WaText').value.trim();
      if (!phone || !message) {
        wStatus.className = 'dm-p4-status err';
        wStatus.textContent = 'Lengkapkan nombor telefon dan teks mesej.';
        return;
      }
      queueBtn.disabled = true;
      wStatus.className = 'dm-p4-status';
      wStatus.textContent = 'Memasukkan mesej ke antrean Fonnte GAS…';
      try {
        const syncCfg = await api.getSheetsSyncConfig().catch(() => ({}));
        const targetWebhook = moduleCfg.waWebhookUrl || syncCfg.webhookUrl || '';
        if (!targetWebhook) {
          throw new Error('Tetapkan URL Web App GAS (/exec) dalam "Segerak Sheets" atau "Resit & WA" dahulu.');
        }
        const res = await api.triggerWaWebhookQueue({
          phone,
          name: order.name || order.fullName || '',
          message,
          orderId: order.orderRef || order.id || '',
          eventType: 'STATUS_' + String(order.status || 'BAHARU').toUpperCase(),
          webhookUrl: targetWebhook,
          token: syncCfg.syncToken || ''
        });
        wStatus.className = 'dm-p4-status ok';
        wStatus.textContent = res.message || 'Mesej dimasukkan ke antrean WhatsApp GAS.';
      } catch (err) {
        wStatus.className = 'dm-p4-status err';
        wStatus.textContent = err.message || 'Gagal menghantar ke antrean GAS.';
      } finally {
        queueBtn.disabled = false;
      }
    };
  }

  dlg.showModal();
}

// ============================================================================
// 5. Dialog Cerminan Google Sheets & Tetapan Modul (Panel Admin)
// ============================================================================

async function openSheetsSyncModal() {
  ensureModalStyles();
  const api = getApi();
  if (!api) return;
  let dlg = document.getElementById('dmSheetsSyncDialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'dmSheetsSyncDialog';
    dlg.className = 'dm-p4-dialog';
    document.body.appendChild(dlg);
  }

  dlg.innerHTML = `
    <div class="dm-p4-head">
      <h3>Cerminan & Penyegerakan Google Sheets</h3>
      <button type="button" class="dm-p4-close" id="dmSyncClose">Tutup</button>
    </div>
    <div class="dm-p4-body">
      <p style="font-size:13px;color:#665353;margin:0">
        Firebase kekal sebagai pangkalan data utama yang pantas dan masa nyata. Gunakan cerminan berkelompok (<em>batch sync</em>) ini untuk menyalin tempahan, item, dan ringkasan zon ke Google Sheets bagi bacaan serta arkib urusetia.
      </p>
      <div id="dmSyncSummary" style="background:#FAF6EE;border:1px solid #E4DFD5;border-radius:10px;padding:12px;font-size:13px">Memuatkan status penyegerakan…</div>
      <div class="dm-p4-row">
        <button type="button" class="dm-p4-btn" id="dmSyncRunNow">Segerak Sekarang ke Google Sheets</button>
        <button type="button" class="dm-p4-btn secondary" id="dmSyncDownloadJson">Eksport Sandaran JSON</button>
        <a id="dmSyncOpenSheet" class="dm-p4-btn secondary" target="_blank" rel="noopener noreferrer" hidden>Buka Google Sheets</a>
      </div>
      <div style="background:#FDF2F4;border:1px solid #E5BFC6;border-radius:10px;padding:12px;display:grid;gap:8px">
        <strong style="font-size:13px;color:#4D0211">Import Migrasi Data Sebenar dari Google Sheets (Admin Utama)</strong>
        <p style="font-size:12px;color:#665353;margin:0">
          Muat naik fail <code>migrasi-tempahan-baju-*.json</code> hasil eksport <code>ExportFirebase.gs</code> untuk memindahkan 100% tetapan kempen, harga, PIC, bank/QR, 4 gambar mockup PNG, pentadbir, tempahan & audit terus ke Firebase tanpa kunci Service Account.
        </p>
        <div class="dm-p4-row">
          <input id="dmImportJsonFile" type="file" accept="application/json,.json" style="font-size:12px;max-width:260px">
          <button type="button" class="dm-p4-btn" id="dmImportJsonBtn">Import Migrasi JSON Sekarang</button>
        </div>
        <p id="dmImportStatus" class="dm-p4-status" style="margin:0"></p>
      </div>
      <hr style="border:0;border-top:1px solid #e6ded4;margin:2px 0">
      <form id="dmSyncForm" style="display:grid;gap:10px">
        <label class="dm-p4-field">
          <span>URL Web App GAS (SheetsMirror.gs /exec)</span>
          <input id="dmSyncUrl" type="url" placeholder="https://script.google.com/macros/s/.../exec">
        </label>
        <label class="dm-p4-field">
          <span>Token Rahsia Penyegerakan (SYNC_SECRET_TOKEN)</span>
          <input id="dmSyncToken" type="password" placeholder="Sama dengan Script Properties SYNC_SECRET_TOKEN">
        </label>
        <label class="dm-p4-field">
          <span>Pautan Google Sheets (Pilihan)</span>
          <input id="dmSyncSheetUrl" type="url" placeholder="https://docs.google.com/spreadsheets/d/...">
        </label>
        <div class="dm-p4-row">
          <button type="submit" class="dm-p4-btn secondary" id="dmSyncSaveBtn">Simpan Konfigurasi Cerminan</button>
        </div>
      </form>
      <p id="dmSyncStatus" class="dm-p4-status" style="margin:0"></p>
    </div>
  `;

  dlg.querySelector('#dmSyncClose').onclick = () => dlg.close();
  dlg.showModal();

  const summary = dlg.querySelector('#dmSyncSummary');
  const status = dlg.querySelector('#dmSyncStatus');
  const openSheet = dlg.querySelector('#dmSyncOpenSheet');

  const refreshSyncInfo = async () => {
    try {
      const cfg = await api.getSheetsSyncConfig();
      dlg.querySelector('#dmSyncUrl').value = cfg.webhookUrl || '';
      dlg.querySelector('#dmSyncToken').value = cfg.syncToken || '';
      dlg.querySelector('#dmSyncSheetUrl').value = cfg.sheetUrl || '';
      summary.innerHTML = cfg.lastSyncAt
        ? `<strong>Penyegerakan Terakhir:</strong> ${escapeHtml(cfg.lastSyncAt)}<br><strong>Rekod Disalin:</strong> ${cfg.lastSyncCount} tempahan · <strong>Oleh:</strong> ${escapeHtml(cfg.lastSyncBy)}`
        : 'Belum pernah disegerak ke Google Sheets. Masukkan URL Web App <code>SheetsMirror.gs</code> di bawah dan tekan <strong>Simpan</strong>.';
      if (cfg.sheetUrl) {
        openSheet.href = cfg.sheetUrl;
        openSheet.hidden = false;
      } else {
        openSheet.hidden = true;
      }
    } catch (err) {
      status.className = 'dm-p4-status err';
      status.textContent = err.message || 'Gagal memuatkan konfigurasi cerminan.';
    }
  };
  await refreshSyncInfo();

  dlg.querySelector('#dmSyncForm').onsubmit = async e => {
    e.preventDefault();
    status.className = 'dm-p4-status';
    status.textContent = 'Menyimpan konfigurasi…';
    try {
      await api.saveSheetsSyncConfig({
        webhookUrl: dlg.querySelector('#dmSyncUrl').value,
        syncToken: dlg.querySelector('#dmSyncToken').value,
        sheetUrl: dlg.querySelector('#dmSyncSheetUrl').value
      });
      await refreshSyncInfo();
      status.className = 'dm-p4-status ok';
      status.textContent = 'Konfigurasi cerminan Google Sheets disimpan.';
    } catch (err) {
      status.className = 'dm-p4-status err';
      status.textContent = err.message || 'Gagal menyimpan konfigurasi.';
    }
  };

  dlg.querySelector('#dmSyncRunNow').onclick = async () => {
    const btn = dlg.querySelector('#dmSyncRunNow');
    btn.disabled = true;
    status.className = 'dm-p4-status';
    status.textContent = 'Menghantar kumpulan tempahan ke Google Sheets…';
    try {
      const res = await api.syncCampaignToSheets();
      await refreshSyncInfo();
      status.className = 'dm-p4-status ok';
      status.textContent = `Berjaya! ${res.count} tempahan disegerak ke Google Sheets pada ${res.syncedAt}.`;
    } catch (err) {
      status.className = 'dm-p4-status err';
      status.textContent = err.message || 'Penyegerakan ke Google Sheets gagal.';
    } finally {
      btn.disabled = false;
    }
  };

  dlg.querySelector('#dmSyncDownloadJson').onclick = () => {
    const st = cachedAdminState || (typeof window.__DM_GET_ADMIN_STATE__ === 'function' ? window.__DM_GET_ADMIN_STATE__() : null);
    const blob = new Blob([JSON.stringify({
      exportedAt: new Date().toISOString(),
      campaign: st?.branding?.title || '',
      orders: st?.orders || []
    }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sandaran-tempahan-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    status.className = 'dm-p4-status ok';
    status.textContent = 'Fail sandaran JSON berjaya dimuat turun.';
  };

  const importBtn = dlg.querySelector('#dmImportJsonBtn');
  const importFile = dlg.querySelector('#dmImportJsonFile');
  const importStatus = dlg.querySelector('#dmImportStatus');
  if (importBtn && importFile) {
    importBtn.onclick = async () => {
      const file = importFile.files?.[0];
      if (!file) {
        importStatus.className = 'dm-p4-status err';
        importStatus.textContent = 'Sila pilih fail migrasi-tempahan-baju-*.json dahulu.';
        return;
      }
      importBtn.disabled = true;
      importStatus.className = 'dm-p4-status';
      importStatus.textContent = 'Membaca fail JSON migrasi…';
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        const res = await api.importMigrationJson(json, msg => {
          importStatus.textContent = msg;
        });
        importStatus.className = 'dm-p4-status ok';
        importStatus.textContent =
          `Import selesai! ${res.mockupsUploaded} gambar mockup, ${res.qrUploaded ? 'QR DuitNow, ' : ''}` +
          `${res.adminsImported} pentadbir, ${res.ordersImported} tempahan & ${res.auditImported} rekod audit berjaya disimpan. Muat semula halaman untuk melihat perubahan.`;
        setTimeout(() => window.location.reload(), 2000);
      } catch (err) {
        importStatus.className = 'dm-p4-status err';
        importStatus.textContent = err.message || 'Gagal mengimport fail migrasi JSON.';
      } finally {
        importBtn.disabled = false;
      }
    };
  }
}

async function openModulesConfigModal() {
  ensureModalStyles();
  const api = getApi();
  if (!api) return;
  moduleCfg = await api.getModulesConfig().catch(() => ({ ...DEFAULT_MODULES }));

  let dlg = document.getElementById('dmModulesDialog');
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'dmModulesDialog';
    dlg.className = 'dm-p4-dialog';
    document.body.appendChild(dlg);
  }
  dlg.innerHTML = `
    <div class="dm-p4-head">
      <h3>Tetapan Resit Thermal & Templat WhatsApp</h3>
      <button type="button" class="dm-p4-close" id="dmModClose">Tutup</button>
    </div>
    <form class="dm-p4-body" id="dmModForm">
      <div class="dm-p4-row">
        <label class="dm-p4-field" style="flex:1">
          <span>Lebar Kertas Thermal Lalai</span>
          <select id="dmModWidth">
            <option value="58" ${moduleCfg.thermalWidth === 58 ? 'selected' : ''}>58 mm (32 lajur)</option>
            <option value="80" ${moduleCfg.thermalWidth === 80 ? 'selected' : ''}>80 mm (48 lajur)</option>
          </select>
        </label>
        <label class="dm-p4-field" style="flex:1">
          <span>Potong Kertas Automatik</span>
          <select id="dmModCut">
            <option value="true" ${moduleCfg.thermalAutoCut ? 'selected' : ''}>Aktif</option>
            <option value="false" ${!moduleCfg.thermalAutoCut ? 'selected' : ''}>Nyahaktif</option>
          </select>
        </label>
      </div>
      <label class="dm-p4-field">
        <span>Nota Kaki Resit Thermal</span>
        <input id="dmModFooter" type="text" maxlength="220" value="${escapeHtml(moduleCfg.thermalFooterNote)}">
      </label>
      <label class="dm-p4-field">
        <span>Templat WA · Status Disahkan <small style="font-weight:400;color:#665353">({nama}, {id}, {kempen}, {helai}, {jumlah}, {lokasi})</small></span>
        <textarea id="dmModWaOk" rows="3">${escapeHtml(moduleCfg.waTemplateDisahkan)}</textarea>
      </label>
      <label class="dm-p4-field">
        <span>Templat WA · Status Pending</span>
        <textarea id="dmModWaPend" rows="2">${escapeHtml(moduleCfg.waTemplatePending)}</textarea>
      </label>
      <label class="dm-p4-field">
        <span>URL Webhook Notifikasi WA GAS (Pilihan · untuk Fonnte)</span>
        <input id="dmModWaUrl" type="url" value="${escapeHtml(moduleCfg.waWebhookUrl || '')}" placeholder="https://script.google.com/macros/s/.../exec">
      </label>
      <div class="dm-p4-row">
        <button type="submit" class="dm-p4-btn">Simpan Tetapan Modul</button>
      </div>
      <p id="dmModStatus" class="dm-p4-status" style="margin:0"></p>
    </form>
  `;
  dlg.querySelector('#dmModClose').onclick = () => dlg.close();
  dlg.querySelector('#dmModForm').onsubmit = async e => {
    e.preventDefault();
    const status = dlg.querySelector('#dmModStatus');
    status.className = 'dm-p4-status';
    status.textContent = 'Menyimpan tetapan modul…';
    try {
      moduleCfg = await api.saveModulesConfig({
        ...moduleCfg,
        thermalWidth: Number(dlg.querySelector('#dmModWidth').value),
        thermalAutoCut: dlg.querySelector('#dmModCut').value === 'true',
        thermalFooterNote: dlg.querySelector('#dmModFooter').value,
        waTemplateDisahkan: dlg.querySelector('#dmModWaOk').value,
        waTemplatePending: dlg.querySelector('#dmModWaPend').value,
        waWebhookUrl: dlg.querySelector('#dmModWaUrl').value
      });
      status.className = 'dm-p4-status ok';
      status.textContent = 'Tetapan resit thermal & WhatsApp berjaya disimpan.';
    } catch (err) {
      status.className = 'dm-p4-status err';
      status.textContent = err.message || 'Gagal menyimpan tetapan modul.';
    }
  };
  dlg.showModal();
}

// ============================================================================
// 6. Integrasi Automatik ke UI Admin & Borang Pembeli (Tanpa Mengubah Stitch)
// ============================================================================

function initAdminEnhancements() {
  window.addEventListener('dm:orders-updated', e => {
    cachedAdminState = e.detail;
    const api = getApi();
    if (api) api.getModulesConfig().then(c => { moduleCfg = c; }).catch(() => {});
    injectAdminToolbarButtons();
  });

  function injectAdminToolbarButtons() {
    const controls = document.querySelector('.sync .controls');
    if (!controls || document.getElementById('dmBtnSheetsSync')) return;
    const syncBtn = document.createElement('button');
    syncBtn.id = 'dmBtnSheetsSync';
    syncBtn.type = 'button';
    syncBtn.className = 'quiet';
    syncBtn.textContent = 'Segerak Sheets';
    syncBtn.title = 'Segerak data Firebase ke Google Sheets atau muat turun sandaran JSON';
    syncBtn.addEventListener('click', openSheetsSyncModal);

    const modBtn = document.createElement('button');
    modBtn.id = 'dmBtnPhase4Cfg';
    modBtn.type = 'button';
    modBtn.className = 'quiet';
    modBtn.textContent = 'Resit & WA';
    modBtn.title = 'Tetapan Pencetak Thermal 58/80mm & Templat WhatsApp';
    modBtn.addEventListener('click', openModulesConfigModal);

    controls.append(syncBtn, modBtn);
  }

  // Tambah butang "Resit / WA" pada setiap baris jadual tempahan Admin secara automatik
  function attachRowButtons() {
    const tbody = document.getElementById('orders');
    if (!tbody || !cachedAdminState?.orders?.length) return;
    const byRef = new Map();
    for (const o of cachedAdminState.orders) {
      byRef.set(o.orderRef || o.id, o);
      byRef.set(o.id, o);
    }
    for (const tr of tbody.querySelectorAll('tr')) {
      const actions = tr.querySelector('.actions');
      if (!actions || actions.querySelector('.dm-p4-row-btn')) continue;
      const refText = tr.querySelector('.order-id')?.textContent?.trim();
      const order = refText ? byRef.get(refText) : null;
      if (!order) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiet dm-p4-row-btn';
      btn.textContent = 'Resit / WA';
      btn.title = 'Cetak Resit Thermal, Kwitansi PDF Ber-QR, atau hantar WhatsApp';
      btn.addEventListener('click', () => openThermalAndWaModal(order, 'thermal'));
      actions.append(btn);
    }
  }

  const startObserver = () => {
    injectAdminToolbarButtons();
    const tbody = document.getElementById('orders');
    if (!tbody) return;
    const observer = new MutationObserver(() => attachRowButtons());
    observer.observe(tbody, { childList: true });
    attachRowButtons();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }
}

function initBuyerEnhancements() {
  // 1. Semak jika halaman dibuka daripada imbasan QR Verifikasi (?verify=...)
  const params = new URLSearchParams(window.location.search);
  const verifyRaw = params.get('verify');
  if (verifyRaw) {
    try {
      const v = JSON.parse(verifyRaw);
      ensureModalStyles();
      const showVerify = () => {
        const dlg = document.createElement('dialog');
        dlg.className = 'dm-p4-dialog';
        dlg.innerHTML = `
          <div class="dm-p4-head">
            <h3>Pengesahan Slip Tempahan Rasmi</h3>
            <button type="button" class="dm-p4-close" id="dmVerClose">Tutup</button>
          </div>
          <div class="dm-p4-body">
            <div style="background:#eefbf4;border:1px solid #b7ead1;border-radius:10px;padding:12px;color:#087850;font-weight:700;font-size:14px">
              Kod Verifikasi Slip: ${escapeHtml(v.c || '-')}
            </div>
            <div style="display:grid;gap:6px;font-size:14px">
              <div><strong>No. Rujukan:</strong> ${escapeHtml(v.id || '-')}</div>
              <div><strong>Nama Pembeli:</strong> ${escapeHtml(v.n || '-')}</div>
              <div><strong>Kuantiti:</strong> ${escapeHtml(v.p || '-')} helai</div>
              <div><strong>Jumlah Bayaran:</strong> RM ${escapeHtml(v.t || '0.00')}</div>
              <div><strong>Tarikh:</strong> ${escapeHtml(v.d || '-')}</div>
              <div><strong>Status Semasa Slip:</strong> ${escapeHtml(v.s || 'Baharu')}</div>
            </div>
            <p style="font-size:12px;color:#665353;margin:0">Nota: Untuk semakan status terkini, urusetia boleh mengesahkan nombor rujukan ini dalam Panel Admin.</p>
          </div>
        `;
        document.body.appendChild(dlg);
        dlg.querySelector('#dmVerClose').onclick = () => dlg.close();
        dlg.showModal();
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showVerify, { once: true });
      else showVerify();
    } catch { /* abaikan parameter tidak sah */ }
  }

  // 2. Tangkap data resit selepas pembeli berjaya menghantar tempahan & tambah butang PDF QR / Thermal / WhatsApp
  const api = getApi();
  if (api) api.getModulesConfig().then(c => { moduleCfg = c; }).catch(() => {});

  const mountBuyerSlipActions = () => {
    const modal = document.getElementById('printReceiptModal');
    if (!modal || document.getElementById('dmBuyerPhase4Bar')) return;
    const footerActions = modal.querySelector('.no-print');
    if (!footerActions) return;

    const bar = document.createElement('div');
    bar.id = 'dmBuyerPhase4Bar';
    bar.className = 'no-print';
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:0 16px 14px';

    const readOrderFromSlip = () => {
      const id = document.getElementById('slipOrderId')?.textContent?.trim() || '';
      const timestamp = document.getElementById('slipTimestamp')?.textContent?.trim() || '';
      const fullName = document.getElementById('slipFullName')?.textContent?.trim() || '';
      const phone = document.getElementById('slipPhone')?.textContent?.trim() || '';
      const parishZone = document.getElementById('slipParish')?.textContent?.trim() || '';
      const totalPieces = parseInt(document.getElementById('slipTotalPieces')?.textContent || '0', 10) || 0;
      const totalStr = (document.getElementById('slipTotalAmount')?.textContent || '').replace(/[^\d.]/g, '') || '0.00';
      const items = [...document.querySelectorAll('#slipItemsList > div')].map(el => {
        const title = el.querySelector('strong')?.textContent?.trim() || '';
        const sub = el.querySelector('span')?.textContent?.trim() || '';
        const qtyMatch = /^(\d+)/.exec(sub);
        const priceMatch = /RM\s*([\d.]+)/.exec(sub);
        const qty = qtyMatch ? Number(qtyMatch[1]) : 1;
        const unitCents = priceMatch ? Math.round(Number(priceMatch[1]) * 100) : 0;
        const sizeMatch = /^([^\s(]+)\s*(?:\((.+)\))?/.exec(title);
        return {
          size: sizeMatch ? sizeMatch[1] : '-',
          type: sizeMatch && sizeMatch[2] ? sizeMatch[2] : title,
          quantity: qty,
          unitPrice: unitCents,
          subtotal: unitCents * qty
        };
      });
      const paymentMethod = document.getElementById('selectedPaymentMethodInput')?.value?.trim() || '';
      const paymentReference = paymentMethod === 'TRANSFER'
        ? (document.getElementById('paymentRefInput')?.value?.trim() || '')
        : '';
      return {
        id, orderRef: id, timestamp, date: timestamp, fullName, name: fullName,
        phone, parishZone, zone: parishZone, totalPieces, total: totalStr,
        totalAmountCents: Math.round(Number(totalStr) * 100), status: 'Baharu',
        paymentMethod, paymentReference, items
      };
    };

    const mkBtn = (label, bg, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = `background:${bg};color:#fff;border:0;border-radius:10px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer`;
      b.addEventListener('click', onClick);
      return b;
    };

    bar.append(
      mkBtn('Kwitansi PDF Ber-QR', '#6B1A24', () => openOfficialPdfReceipt(readOrderFromSlip())),
      mkBtn('Resit Thermal (58/80mm)', '#4D0211', () => openThermalAndWaModal(readOrderFromSlip(), 'thermal')),
      mkBtn('Kongsi ke WhatsApp', '#087850', () => openThermalAndWaModal(readOrderFromSlip(), 'wa'))
    );
    footerActions.parentNode.insertBefore(bar, footerActions);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountBuyerSlipActions, { once: true });
  } else {
    mountBuyerSlipActions();
  }
}

if (IS_ADMIN) initAdminEnhancements();
if (IS_BUYER) initBuyerEnhancements();

// Dedahkan fungsi pembantu global untuk integrasi asli UI Stitch baharu
window.__DM_OPEN_ORDER_TOOLS__ = openThermalAndWaModal;
window.__DM_OPEN_PDF__ = openOfficialPdfReceipt;
window.__DM_OPEN_SHEETS_SYNC__ = openSheetsSyncModal;
window.__DM_OPEN_MODULES_CFG__ = openModulesConfigModal;
window.__DM_BUILD_VERIFY_QR__ = async function (order) {
  const { url, code } = await buildVerifyUrl(order);
  return { url, code, dataUrl: generateQrDataUrl(url, 4) };
};
