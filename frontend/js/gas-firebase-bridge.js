/**
 * Penyambung (Bridge) antara UI asal Borang.html / Admin.html (google.script.run)
 * dengan lapisan pangkalan data Firebase (firebase-db.js).
 *
 * - Membolehkan UI Borang Pembeli dan Panel Admin sedia ada berfungsi terus
 *   di atas Cloud Firestore + Firebase Storage tanpa ubah suai drastik.
 * - Menyediakan pintu masuk Google Sign-In + PIN 4-Digit pada Panel Admin.
 * - Mengaktifkan kemas kini masa nyata (real-time onSnapshot) pada Panel Admin.
 */

import * as api from './firebase-db.js';
import { isFirebaseConfigured } from './firebase-config.js';

const IS_ADMIN_PAGE = document.documentElement.dataset.firebasePage === 'admin';
let adminGateReadyResolve = null;
const adminGateReady = IS_ADMIN_PAGE
  ? new Promise(resolve => { adminGateReadyResolve = resolve; })
  : Promise.resolve();

let ordersUnsubscribe = null;
let subscribedCampaignId = null;
let lastOrderSuccessHandler = null;
let latestAdminPayload = null;

function stopRealtimeOrdersListener() {
  if (typeof ordersUnsubscribe === 'function') {
    try { ordersUnsubscribe(); } catch { /* abaikan */ }
  }
  ordersUnsubscribe = null;
  subscribedCampaignId = null;
}

const METHODS = {
  getPublicCampaign: api.getPublicCampaign,
  getCampaignMockup: api.getCampaignMockup,
  saveOrder: api.saveOrder,
  getOrderAvailability: api.getOrderAvailability,
  setOrderAvailability: api.setOrderAvailability,
  getAdminPanelUrl: api.getAdminPanelUrl,
  getAdminLoginEntry: api.getAdminLoginEntry,
  unlockAdminPinFromPopup: api.unlockAdminPinFromPopup,
  unlockAdminPin: api.unlockAdminPin,
  changeTemporaryAdminPin: api.changeTemporaryAdminPin,
  listAdminOrders: api.listAdminOrders,
  getAdminOrderReceipt: api.getAdminOrderReceipt,
  updateAdminOrderStatus: api.updateAdminOrderStatus,
  undoAdminOrderStatus: api.undoAdminOrderStatus,
  saveAdminOrderNote: api.saveAdminOrderNote,
  listAdminAudit: api.listAdminAudit,
  listSupplierSummary: api.listSupplierSummary,
  saveSupplierDetails: api.saveSupplierDetails,
  getAdminCampaign: api.getAdminCampaign,
  saveAdminCampaign: api.saveAdminCampaign,
  removeCampaignMockup: api.removeCampaignMockup,
  listCampaignTabs: api.listCampaignTabs,
  createShirtCampaign: api.createShirtCampaign,
  setupProjectDrive: api.setupProjectDrive,
  unlockAdminManagement: api.unlockAdminManagement,
  getSheetsSyncConfig: api.getSheetsSyncConfig,
  saveSheetsSyncConfig: api.saveSheetsSyncConfig,
  syncCampaignToSheets: api.syncCampaignToSheets,
  getModulesConfig: api.getModulesConfig,
  saveModulesConfig: api.saveModulesConfig,
  triggerWaWebhookQueue: api.triggerWaWebhookQueue
};

// Dedahkan jambatan modul untuk Fasa 4 & Fasa 6 (Resit Thermal, PDF QR, WhatsApp & Cerminan Sheets)
window.__DM_FIREBASE_API__ = api;
window.__DM_GET_ADMIN_STATE__ = () => latestAdminPayload;

function startRealtimeOrdersListener(campaignId) {
  if (!IS_ADMIN_PAGE || !lastOrderSuccessHandler) return;
  if (ordersUnsubscribe && subscribedCampaignId === campaignId) return;
  stopRealtimeOrdersListener();
  subscribedCampaignId = campaignId;
  api.subscribeAdminOrders(
    data => {
      latestAdminPayload = data;
      window.dispatchEvent(new CustomEvent('dm:orders-updated', { detail: data }));
      if (typeof lastOrderSuccessHandler === 'function') {
        lastOrderSuccessHandler(data);
        const label = document.getElementById('syncLabel');
        if (label) label.textContent = 'Data Firebase masa nyata aktif';
      }
    },
    err => {
      console.warn('Langganan masa nyata Firebase tergendala:', err);
    }
  ).then(unsub => {
    if (subscribedCampaignId === campaignId) {
      ordersUnsubscribe = unsub;
    } else if (typeof unsub === 'function') {
      unsub();
    }
  }).catch(() => {});
}

function safeHttpsUrl(raw) {
  try {
    const parsed = new URL(String(raw || '').trim());
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

async function dispatchCall(methodName, args, onSuccess, onFailure) {
  try {
    if (IS_ADMIN_PAGE && methodName !== 'getAdminPanelUrl') {
      await adminGateReady;
    }
    const fn = METHODS[methodName];
    if (!fn) throw new Error(`Fungsi pelayan tidak ditemui: ${methodName}`);

    if (methodName === 'getAdminPanelUrl' && args[0] === 'logout') {
      stopRealtimeOrdersListener();
    }

    if (methodName === 'listAdminOrders' && typeof onSuccess === 'function') {
      lastOrderSuccessHandler = onSuccess;
    }

    const result = await fn(...args);

    if (methodName === 'getAdminOrderReceipt' && result?.externalUrl) {
      // Resit Google Drive lama daripada migrasi: sahkan URL HTTPS & bina elemen DOM secara selamat (anti-XSS)
      const safeUrl = safeHttpsUrl(result.externalUrl);
      if (!safeUrl) throw new Error('Pautan resit tidak sah atau tidak selamat.');
      const viewer = document.getElementById('receiptViewer');
      const status = document.getElementById('receiptStatus');
      const download = document.getElementById('receiptDownload');
      if (viewer && status) {
        const box = document.createElement('div');
        box.style.cssText = 'padding:20px;text-align:center';
        const note = document.createElement('p');
        note.style.cssText = 'margin-bottom:12px;color:#665353';
        note.textContent = 'Resit ini disimpan dalam Google Drive (rekod lama sebelum migrasi).';
        const link = document.createElement('a');
        link.href = safeUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.style.cssText = 'display:inline-block;background:#E62200;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600';
        link.textContent = 'Buka Resit di Google Drive';
        box.append(note, link);
        viewer.replaceChildren(box);
        status.textContent = '';
        if (download) {
          download.href = safeUrl;
          download.target = '_blank';
          download.rel = 'noopener noreferrer';
          download.removeAttribute('download');
          download.hidden = false;
        }
        return;
      }
    }

    if (methodName === 'listAdminOrders') {
      latestAdminPayload = result;
      window.dispatchEvent(new CustomEvent('dm:orders-updated', { detail: result }));
    }

    if (typeof onSuccess === 'function') onSuccess(result);

    if (methodName === 'listAdminOrders') {
      const label = document.getElementById('syncLabel');
      if (label) label.textContent = 'Data Firebase masa nyata aktif';
      startRealtimeOrdersListener(result?.campaignId || '');
    }
    if (methodName === 'createShirtCampaign') {
      stopRealtimeOrdersListener();
    }
  } catch (error) {
    if (typeof onFailure === 'function') {
      onFailure(error instanceof Error ? error : new Error(String(error)));
    } else {
      console.error(`[Firebase Bridge] ${methodName}:`, error);
    }
  }
}

function createRunner(successHandler = null, failureHandler = null) {
  const runner = {
    withSuccessHandler(fn) {
      return createRunner(fn, failureHandler);
    },
    withFailureHandler(fn) {
      return createRunner(successHandler, fn);
    }
  };
  return new Proxy(runner, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop !== 'string') return undefined;
      return (...args) => {
        dispatchCall(prop, args, successHandler, failureHandler);
      };
    }
  });
}

// ============================================================================
// Pintu Masuk Pentadbir (Google Sign-In + PIN 4-Digit) untuk Panel Admin
// ============================================================================

function mountAdminAuthGate() {
  const overlay = document.createElement('div');
  overlay.id = 'firebaseAdminGate';
  overlay.className = 'fixed inset-0 z-[9999] bg-light-surface-container-low text-light-on-background font-body antialiased flex flex-col items-center justify-center px-gutter-md sm:px-gutter-lg py-gutter-lg sm:py-gutter-xl gap-gutter-lg overflow-y-auto';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#F8F9FA;';
  overlay.innerHTML = `
    <section class="w-full max-w-md rounded-xl bg-light-surface border border-light-outline-variant p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg">
      <!-- Brand Header -->
      <div class="flex items-center gap-gutter-sm">
        <span class="inline-flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-lg bg-light-primary-container text-light-on-primary-container shrink-0">
          <span class="material-symbols-outlined text-title-lg" style="font-variation-settings: 'FILL' 1;" aria-hidden="true">admin_panel_settings</span>
        </span>
        <div class="flex flex-col">
          <span class="font-headline text-title-md text-light-on-surface">Panel Admin &amp; Urusetia</span>
          <span class="font-label text-label-sm text-light-on-surface-variant">Chapel St. Dominic Tambulion</span>
        </div>
      </div>

      <!-- Title & Description -->
      <div class="flex flex-col gap-gutter-xs">
        <h1 id="fbGateTitle" class="font-headline text-headline-lg-mobile sm:text-headline-md text-light-on-surface text-balance">Log masuk dengan akaun Google</h1>
        <p id="fbGateDesc" class="font-body text-body-md text-light-on-surface-variant text-pretty">
          Gunakan e-mel Google rasmi yang didaftarkan oleh penyelaras untuk mengurus tempahan baju, pengesahan resit, dan pesanan kilang.
        </p>
      </div>

      <!-- Step 1: Google Sign-In Button (Exact Stitch Lapak Style) -->
      <div id="fbGateStepGoogle" class="flex flex-col gap-gutter-sm">
        <button id="fbGoogleSignInBtn" type="button" class="w-full inline-flex items-center justify-center gap-3 rounded-full bg-light-surface border border-light-outline-variant px-5 sm:px-6 py-3.5 font-label text-label-lg text-light-on-surface hover:bg-light-surface-container transition-colors duration-state-change disabled:opacity-50 cursor-pointer">
          <svg viewBox="0 0 24 24" class="w-5 h-5 shrink-0" aria-hidden="true">
            <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"></path>
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"></path>
            <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"></path>
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"></path>
          </svg>
          <span>Teruskan dengan Google</span>
        </button>
      </div>

      <!-- Step 2: 4-Digit Admin PIN Form -->
      <form id="fbGateStepPin" hidden class="flex flex-col gap-gutter-sm">
        <label id="fbPinLabel" for="fbPinInput" class="font-label text-label-sm text-light-on-surface">PIN Panel Admin (4 digit)</label>
        <input id="fbPinInput" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required placeholder="••••" class="w-full rounded-md bg-light-surface-container-low border border-light-outline-variant px-4 py-3 font-mono text-title-lg tracking-[0.4em] text-center text-light-on-surface focus:border-light-primary-container focus:ring-1 focus:ring-light-primary-container focus:outline-none">
        <button id="fbPinSubmitBtn" type="submit" class="w-full inline-flex items-center justify-center gap-2 rounded-full bg-light-primary-container text-light-on-primary-container px-6 py-3.5 font-label text-label-lg hover:bg-light-primary transition-colors duration-state-change disabled:opacity-50 cursor-pointer">Sahkan PIN</button>
        <button id="fbSwitchAccountBtn" type="button" class="w-full inline-flex items-center justify-center gap-2 rounded-full bg-light-surface-container border border-light-outline-variant px-5 py-2.5 font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-high transition-colors duration-state-change cursor-pointer">Tukar Akaun Google</button>
      </form>

      <!-- Status / Error Alert -->
      <p id="fbGateStatus" role="status" class="rounded-lg bg-light-error-container text-light-on-error-container px-3.5 py-2.5 font-label text-label-sm empty:hidden"></p>

      <!-- Restricted Access Notice -->
      <div class="rounded-lg bg-light-surface-container border border-light-outline-variant p-gutter-md flex items-start gap-gutter-sm">
        <span class="material-symbols-outlined text-light-primary text-title-lg shrink-0" aria-hidden="true">verified_user</span>
        <div class="flex flex-col gap-0.5">
          <span class="font-label text-label-sm text-light-on-surface">Akses Terhad Urusetia</span>
          <p class="font-body text-body-md text-light-on-surface-variant">
            Hanya e-mel Google yang diluluskan dalam senarai urusetia dibenarkan mengakses panel ini.
          </p>
        </div>
      </div>
    </section>

    <a href="./index.html" target="_top" class="inline-flex items-center gap-1.5 font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface transition-colors duration-state-change">
      <span class="material-symbols-outlined text-title-md" aria-hidden="true">arrow_back</span>
      <span>Kembali ke Borang Tempahan</span>
    </a>
  `;
  document.body.appendChild(overlay);

  const titleEl = overlay.querySelector('#fbGateTitle');
  const desc = overlay.querySelector('#fbGateDesc');
  const stepGoogle = overlay.querySelector('#fbGateStepGoogle');
  const stepPin = overlay.querySelector('#fbGateStepPin');
  const pinLabel = overlay.querySelector('#fbPinLabel');
  const pinInput = overlay.querySelector('#fbPinInput');
  const status = overlay.querySelector('#fbGateStatus');
  const googleBtn = overlay.querySelector('#fbGoogleSignInBtn');
  const pinBtn = overlay.querySelector('#fbPinSubmitBtn');
  const switchBtn = overlay.querySelector('#fbSwitchAccountBtn');

  const DEFAULT_TITLE = 'Log masuk dengan akaun Google';
  const DEFAULT_DESC = 'Gunakan e-mel Google rasmi yang didaftarkan oleh penyelaras untuk mengurus tempahan baju, pengesahan resit, dan pesanan kilang.';

  let tempPinMode = false;

  async function refreshGate() {
    if (!isFirebaseConfigured()) {
      status.textContent = 'Sila isi konfigurasi Firebase dalam frontend/js/firebase-config.js dahulu.';
      googleBtn.disabled = true;
      return;
    }
    try {
      const state = await api.getAdminAuthStatus();
      if (!state.signedIn) {
        titleEl.textContent = DEFAULT_TITLE;
        desc.textContent = DEFAULT_DESC;
        stepGoogle.hidden = false;
        stepPin.hidden = true;
        status.textContent = '';
        return;
      }
      if (!state.isAdmin) {
        titleEl.textContent = DEFAULT_TITLE;
        desc.textContent = DEFAULT_DESC;
        stepGoogle.hidden = false;
        stepPin.hidden = true;
        status.textContent = `Akaun ${state.email} tidak berdaftar sebagai pentadbir aktif.`;
        return;
      }
      if (state.pinVerified) {
        overlay.remove();
        adminGateReadyResolve();
        return;
      }
      tempPinMode = Boolean(state.needsTempPinChange);
      titleEl.textContent = tempPinMode ? 'Tetapkan PIN Baharu' : 'Pengesahan PIN Urusetia';
      desc.textContent = tempPinMode
        ? `Akaun: ${state.email}. Sila tetapkan PIN baharu 4 digit untuk meneruskan.`
        : `Akaun disahkan: ${state.email}. Masukkan PIN 4 digit untuk membuka panel admin.`;
      pinLabel.textContent = tempPinMode ? 'PIN Baharu (4 digit)' : 'PIN Panel Admin (4 digit)';
      pinBtn.textContent = tempPinMode ? 'Simpan PIN Baharu' : 'Sahkan PIN';
      stepGoogle.hidden = true;
      stepPin.hidden = false;
      status.textContent = '';
      pinInput.focus();
    } catch (err) {
      status.textContent = err.message || 'Gagal menyemak status log masuk.';
    }
  }

  googleBtn.addEventListener('click', async () => {
    googleBtn.disabled = true;
    status.textContent = 'Membuka log masuk Google…';
    try {
      await api.signInAdminWithGoogle();
      await refreshGate();
    } catch (err) {
      status.textContent = err.message || 'Log masuk Google gagal.';
    } finally {
      googleBtn.disabled = false;
    }
  });

  switchBtn.addEventListener('click', async () => {
    await api.logoutAdmin();
    await refreshGate();
  });

  stepPin.addEventListener('submit', async e => {
    e.preventDefault();
    pinBtn.disabled = true;
    status.textContent = 'Mengesahkan PIN…';
    try {
      if (tempPinMode) await api.changeTemporaryAdminPin(pinInput.value);
      else await api.unlockAdminPin(pinInput.value);
      pinInput.value = '';
      await refreshGate();
    } catch (err) {
      pinInput.value = '';
      status.textContent = err.message || 'PIN tidak sah.';
      pinInput.focus();
    } finally {
      pinBtn.disabled = false;
    }
  });

  api.onAdminAuthChanged(() => {
    refreshGate();
  });
}

// ============================================================================
// Aktifkan Penyambung & Proses Sebarang Panggilan Beratur
// ============================================================================

const queuedCalls = window.__FIREBASE_GAS_QUEUE__ || [];
window.google = window.google || {};
window.google.script = window.google.script || {};
window.google.script.run = createRunner();

if (IS_ADMIN_PAGE) {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAdminAuthGate, { once: true });
  } else {
    mountAdminAuthGate();
  }
}

for (const call of queuedCalls) {
  dispatchCall(call.method, call.args, call.onSuccess, call.onFailure);
}
window.__FIREBASE_GAS_QUEUE__ = [];
