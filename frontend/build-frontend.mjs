#!/usr/bin/env node
/**
 * Skrip pembina frontend Firebase daripada fail asal apps-script/Borang.html
 * dan apps-script/Admin.html.
 *
 * Jalankan: node frontend/build-frontend.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function makeQueueStub(pageType) {
  return `<!-- PWA & Lapisan Sambungan Firebase (Cloud Firestore + Storage + Modul Fasa 4) -->
<link rel="manifest" href="./manifest.json?v=53">
<meta name="theme-color" content="#E62200">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Tempahan Baju STDT">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="icon" type="image/svg+xml" href="./icons/icon.svg?v=53">
<link rel="icon" type="image/png" sizes="192x192" href="./icons/icon-192.png?v=53">
<link rel="apple-touch-icon" sizes="192x192" href="./icons/icon-192.png?v=53">
<script>
  document.documentElement.dataset.firebasePage = ${JSON.stringify(pageType)};
  (function () {
    const queue = (window.__FIREBASE_GAS_QUEUE__ = []);
    function stub(onSuccess, onFailure) {
      return new Proxy(
        {
          withSuccessHandler(fn) { return stub(fn, onFailure); },
          withFailureHandler(fn) { return stub(onSuccess, fn); }
        },
        {
          get(target, prop) {
            if (prop in target) return target[prop];
            if (typeof prop !== 'string') return undefined;
            return function (...args) {
              queue.push({ method: prop, args, onSuccess, onFailure });
            };
          }
        }
      );
    }
    window.google = window.google || {};
    window.google.script = window.google.script || {};
    window.google.script.run = stub(null, null);
  })();
</script>
<script defer src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"></script>
<script type="module" src="./js/gas-firebase-bridge.js"></script>
<script defer src="./js/pwa-register.js"></script>
<script type="module" src="./js/phase4-modules.js"></script>`;
}

function buildPage(srcRelative, destRelative, pageType) {
  const srcPath = path.join(repoRoot, srcRelative);
  const destPath = path.join(repoRoot, destRelative);
  let html = fs.readFileSync(srcPath, 'utf8');

  // Buang <base target="_top"> yang khusus untuk iframe Google Apps Script
  html = html.replace(/<base\s+target="_top"\s*>\s*/gi, '');

  // Ganti Tailwind Play CDN (400KB runtime JS) dengan CSS statik pra-kompilasi (~32KB, 0 lag!)
  html = html.replace(/<script\s+src="https:\/\/cdn\.tailwindcss\.com[^"]*"[^>]*><\/script>\s*/gi, '<link rel="stylesheet" href="./css/app.css?v=22">\n  ');
  html = html.replace(/<script\s+id="tailwind-config"[^>]*>[\s\S]*?<\/script>\s*/gi, '');

  // Suntik stub + modul Firebase SELEPAS tag <meta> & Open Graph supaya crawler WhatsApp/FB baca og:image serta-merta
  const stub = makeQueueStub(pageType);
  if (/<link\s+rel="preconnect"/i.test(html)) {
    html = html.replace(/<link\s+rel="preconnect"/i, match => `${stub}\n  ${match}`);
  } else if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, match => `${match}\n${stub}\n`);
  } else {
    html = `${stub}\n${html}`;
  }

  fs.writeFileSync(destPath, html, 'utf8');
  console.log(`Dijana: ${destRelative} (daripada ${srcRelative})`);
}

buildPage('apps-script/Borang.html', 'frontend/index.html', 'buyer');
buildPage('apps-script/Admin.html', 'frontend/admin.html', 'admin');
