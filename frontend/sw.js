/**
 * Service Worker PWA untuk Sistem Tempahan Baju Divine Mercy.
 * - Network-first untuk halaman HTML supaya kemas kini aplikasi sentiasa segar.
 * - Stale-while-revalidate untuk aset statik tempatan (JS, ikon, manifest).
 * - Tidak sesekali menyimpan cache bagi API Firebase, Google Auth, atau Apps Script.
 */

const CACHE_NAME = 'dm-tempahan-pwa-v54';
const MEDIA_CACHE = 'dm-tempahan-media-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './admin.html',
  './css/app.css?v=22',
  './manifest.json?v=54',
  './icons/icon.svg?v=54',
  './icons/icon-192.png?v=54',
  './icons/icon-512.png?v=54',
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
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME && k !== MEDIA_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isCacheablePublicMedia(url) {
  return (
    url.hostname === 'firebasestorage.googleapis.com' &&
    (url.pathname.includes('/o/mockups%2F') || url.pathname.includes('/o/payment%2F'))
  );
}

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

  // Cache-first untuk gambar mockup baju & QR rasmi (URL bertoken unik Firebase Storage -> muat < 5ms serta-merta)
  // Hanya untuk permintaan <img> (elak konflik opaque response dengan CORS fetch muat turun QR)
  if (req.destination === 'image' && isCacheablePublicMedia(url)) {
    event.respondWith(
      caches.open(MEDIA_CACHE).then(cache =>
        cache.match(req).then(cached => {
          if (cached) return cached;
          return fetch(req).then(res => {
            if (res && (res.ok || res.type === 'opaque')) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          });
        })
      )
    );
    return;
  }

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
