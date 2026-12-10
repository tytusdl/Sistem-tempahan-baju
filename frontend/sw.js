/**
 * Service Worker PWA untuk Sistem Tempahan Baju Divine Mercy.
 * - Network-first untuk halaman HTML supaya kemas kini aplikasi sentiasa segar.
 * - Stale-while-revalidate untuk aset statik tempatan (JS, ikon, manifest).
 * - Tidak sesekali menyimpan cache bagi API Firebase, Google Auth, atau Apps Script.
 */

const CACHE_NAME = 'dm-tempahan-pwa-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './admin.html',
  './css/app.css?v=13',
  './manifest.json',
  './icons/icon.svg',
  './js/firebase-config.js',
  './js/firebase-db.js',
  './js/gas-firebase-bridge.js',
  './js/pwa-register.js',
  './js/phase4-modules.js'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function shouldBypassCache(url) {
  const host = url.hostname;
  return (
    host.includes('googleapis.com') ||
    host.includes('firebaseio.com') ||
    host.includes('firebasestorage.app') ||
    host.includes('identitytoolkit') ||
    host.includes('securetoken') ||
    host.includes('script.google.com') ||
    host.includes('script.googleusercontent.com') ||
    host.includes('accounts.google.com')
  );
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin || shouldBypassCache(url)) return;

  // Network-first untuk dokumen HTML, skrip JS & CSS tempatan (sentiasa dapat versi terbaru)
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then(cached => cached || (req.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
    return;
  }

  // Stale-while-revalidate untuk skrip tempatan dan ikon
  event.respondWith(
    caches.match(req).then(cached => {
      const networkFetch = fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
