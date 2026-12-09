/**
 * Pendaftaran Service Worker & Butang Pemasangan PWA (Install as App).
 */
(function () {
  if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(err => {
        console.warn('[PWA] Pendaftaran Service Worker gagal:', err);
      });
    });
  }

  let deferredPrompt = null;
  let installBtn = null;

  function ensureInstallButton() {
    if (installBtn) return installBtn;
    installBtn = document.createElement('button');
    installBtn.id = 'dmPwaInstallBtn';
    installBtn.type = 'button';
    installBtn.hidden = true;
    installBtn.textContent = 'Pasang Aplikasi';
    installBtn.title = 'Pasang Sistem Tempahan Baju sebagai aplikasi di skrin utama';
    installBtn.style.cssText = [
      'position:fixed', 'right:16px', 'bottom:16px', 'z-index:8500',
      'background:#6B1A24', 'color:#FDF9F3', 'border:1px solid #C59B27',
      'border-radius:999px', 'padding:10px 16px', 'font:600 13px/1 system-ui,sans-serif',
      'box-shadow:0 8px 20px rgba(77,2,17,.22)', 'cursor:pointer',
      'display:inline-flex', 'align-items:center', 'gap:6px'
    ].join(';');
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      installBtn.disabled = true;
      try {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
      } finally {
        deferredPrompt = null;
        installBtn.hidden = true;
        installBtn.disabled = false;
      }
    });
    document.body.appendChild(installBtn);
    return installBtn;
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    const btn = ensureInstallButton();
    btn.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
  });
})();
