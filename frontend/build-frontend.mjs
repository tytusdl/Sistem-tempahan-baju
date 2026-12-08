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
  return `<!-- Lapisan Sambungan Firebase (Cloud Firestore + Storage) -->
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
<script type="module" src="./js/gas-firebase-bridge.js"></script>`;
}

function buildPage(srcRelative, destRelative, pageType) {
  const srcPath = path.join(repoRoot, srcRelative);
  const destPath = path.join(repoRoot, destRelative);
  let html = fs.readFileSync(srcPath, 'utf8');

  // Buang <base target="_top"> yang khusus untuk iframe Google Apps Script
  html = html.replace(/<base\s+target="_top"\s*>\s*/gi, '');

  // Suntik stub + modul Firebase di permulaan <head>
  const stub = makeQueueStub(pageType);
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, match => `${match}\n${stub}\n`);
  } else {
    html = `${stub}\n${html}`;
  }

  fs.writeFileSync(destPath, html, 'utf8');
  console.log(`Dijana: ${destRelative} (daripada ${srcRelative})`);
}

buildPage('apps-script/Borang.html', 'frontend/index.html', 'buyer');
buildPage('apps-script/Admin.html', 'frontend/admin.html', 'admin');
