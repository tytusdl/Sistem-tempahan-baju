/**
 * Pendaftaran Service Worker & Sokongan Pemasangan PWA (Install as App).
 * Menyediakan fungsi global window.installPwa() untuk butang header Stitch.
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

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
  });

  window.installPwa = async function () {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
      } finally {
        deferredPrompt = null;
      }
      return;
    }
    alert('Untuk pasang aplikasi: klik ikon pasang di bar alamat pelayar atau pilih "Tambah ke Skrin Utama" (Add to Home Screen).');
  };
})();
