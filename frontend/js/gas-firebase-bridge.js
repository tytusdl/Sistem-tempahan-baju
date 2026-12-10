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
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#F8F9FA;display:flex;align-items:center;justify-content:center;padding:20px;font-family:"Plus Jakarta Sans",system-ui,sans-serif';
  overlay.innerHTML = `
    <div style="width:100%;max-width:400px;background:#FFFFFF;border:1px solid #E4E6EB;border-radius:24px;padding:28px">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
        <span style="display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:12px;background:#E62200;color:#FFFFFF;font-size:20px;font-weight:800">🔒</span>
        <div>
          <h2 style="margin:0;color:#18181B;font-size:20px;font-weight:700">Panel Admin</h2>
          <span style="font-size:12px;color:#5B6170;font-weight:600">Chapel St. Dominic Tambulion</span>
        </div>
      </div>
      <p id="fbGateDesc" style="margin:0 0 18px;color:#5B6170;font-size:14px;line-height:1.5">Sahkan akaun Google pentadbir berdaftar untuk membuka papan pemuka masa nyata.</p>
      <div id="fbGateStepGoogle">
        <button id="fbGoogleSignInBtn" type="button" style="width:100%;background:#E62200;color:#FFFFFF;border:0;border-radius:999px;padding:12px 18px;font-size:14px;font-weight:700;cursor:pointer">Teruskan dengan Google</button>
      </div>
      <form id="fbGateStepPin" hidden>
        <label id="fbPinLabel" for="fbPinInput" style="display:block;font-size:13px;font-weight:600;margin-bottom:6px;color:#18181B">PIN Panel Admin (4 digit)</label>
        <input id="fbPinInput" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required style="width:100%;box-sizing:border-box;padding:11px 14px;border:1px solid #E4E6EB;background:#F8F9FA;border-radius:12px;font-size:18px;letter-spacing:6px;margin-bottom:12px;color:#18181B">
        <button id="fbPinSubmitBtn" type="submit" style="width:100%;background:#E62200;color:#FFFFFF;border:0;border-radius:999px;padding:12px 18px;font-size:14px;font-weight:700;cursor:pointer">Sahkan PIN</button>
        <button id="fbSwitchAccountBtn" type="button" style="width:100%;margin-top:8px;background:#F5F6F8;color:#18181B;border:1px solid #E4E6EB;border-radius:999px;padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer">Tukar Akaun Google</button>
      </form>
      <p id="fbGateStatus" role="status" style="margin:12px 0 0;font-size:13px;color:#BA1A1A;min-height:18px"></p>
    </div>
  `;
  document.body.appendChild(overlay);

  const desc = overlay.querySelector('#fbGateDesc');
  const stepGoogle = overlay.querySelector('#fbGateStepGoogle');
  const stepPin = overlay.querySelector('#fbGateStepPin');
  const pinLabel = overlay.querySelector('#fbPinLabel');
  const pinInput = overlay.querySelector('#fbPinInput');
  const status = overlay.querySelector('#fbGateStatus');
  const googleBtn = overlay.querySelector('#fbGoogleSignInBtn');
  const pinBtn = overlay.querySelector('#fbPinSubmitBtn');
  const switchBtn = overlay.querySelector('#fbSwitchAccountBtn');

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
        stepGoogle.hidden = false;
        stepPin.hidden = true;
        status.textContent = '';
        return;
      }
      if (!state.isAdmin) {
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
      desc.textContent = tempPinMode
        ? `Akaun: ${state.email}. Sila tetapkan PIN baharu 4 digit.`
        : `Akaun disahkan: ${state.email}. Masukkan PIN 4 digit.`;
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
