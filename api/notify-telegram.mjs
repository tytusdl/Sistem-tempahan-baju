const ALLOWED_ORIGINS = new Set([
  'https://tempahan-baju-stdt.web.app',
  'https://sistem-tempahan-baju-5a05a.web.app',
  'https://sistem-tempahan-baju.vercel.app'
]);

const ORDER_ID_RE = /^[A-Z0-9]{2,10}-[A-Z0-9]{1,12}$/i;
const MAX_NOTIFIED_IDS = 200;
const notifiedIds = new Set();

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(origin)
    }
  });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanText(value, maxLen = 200) {
  return String(value ?? '').trim().slice(0, maxLen);
}

function rememberOrderId(orderId) {
  notifiedIds.add(orderId);
  if (notifiedIds.size > MAX_NOTIFIED_IDS) {
    const oldest = notifiedIds.values().next().value;
    notifiedIds.delete(oldest);
  }
}

export async function OPTIONS(request) {
  const origin = request.headers.get('origin') || '';
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new Response(null, { status: 403, headers: corsHeaders('') });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

export async function POST(request) {
  const origin = request.headers.get('origin') || '';
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse({ ok: false, error: 'Asal permintaan tidak dibenarkan.' }, 403, '');
  }

  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) {
    console.error('[notify-telegram] TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum ditetapkan.');
    return jsonResponse({ ok: false, error: 'Notifikasi Telegram belum dikonfigurasi.' }, 500, origin);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Format JSON tidak sah.' }, 400, origin);
  }

  const isTest = body?.isTest === true;
  const orderId = cleanText(body?.orderId, 24);
  const fullName = cleanText(body?.fullName, 150);
  const items = Array.isArray(body?.items) ? body.items : [];

  if (!ORDER_ID_RE.test(orderId)) {
    return jsonResponse({ ok: false, error: 'ID tempahan tidak sah.' }, 400, origin);
  }
  if (!fullName) {
    return jsonResponse({ ok: false, error: 'Nama pembeli diperlukan.' }, 400, origin);
  }
  if (items.length < 1 || items.length > 64) {
    return jsonResponse({ ok: false, error: 'Senarai item tidak sah.' }, 400, origin);
  }

  if (!isTest && notifiedIds.has(orderId)) {
    return jsonResponse({ ok: true, duplicate: true }, 200, origin);
  }

  const phone = cleanText(body?.phone, 30);
  const zone = cleanText(body?.zone, 80);
  const parish = cleanText(body?.parish, 150);
  const church = cleanText(body?.church, 150);
  const deliveryMethod = cleanText(body?.deliveryMethod, 150);
  const courier = cleanText(body?.courier, 100);
  const shippingAddress = cleanText(body?.shippingAddress, 500);
  const shippingNote = cleanText(body?.shippingNote, 300);
  const timestamp = cleanText(body?.timestamp, 40);
  const paymentMethod = cleanText(body?.paymentMethod, 20).toUpperCase();
  const hasReceipt = body?.hasReceipt === true;

  const totalPiecesRaw = Number(body?.totalPieces);
  const totalPieces = Number.isFinite(totalPiecesRaw) && totalPiecesRaw > 0
    ? Math.floor(totalPiecesRaw)
    : items.reduce((sum, it) => sum + Math.max(0, Number(it?.quantity) || 0), 0);

  const cents = Number(body?.totalAmountCents);
  const totalRm = Number.isFinite(cents) && cents >= 0
    ? (cents / 100).toFixed(2)
    : (Number(body?.total) || 0).toFixed(2);

  const header = isTest
    ? `🧪 <b>UJIAN NOTIFIKASI — ${escapeHtml(orderId)}</b>`
    : `🛍️ <b>TEMPAHAN BAHARU — ${escapeHtml(orderId)}</b>`;

  const zoneLine = [zone, parish, church].filter(Boolean).map(escapeHtml).join(' · ');
  const itemLines = items.slice(0, 20).map(it => {
    const type = escapeHtml(cleanText(it?.type || 'Baju', 80));
    const size = escapeHtml(cleanText(it?.size || '-', 16));
    const qty = Math.max(1, Math.floor(Number(it?.quantity) || 1));
    return `  • ${type} · Saiz ${size} × ${qty}`;
  });
  if (items.length > 20) {
    itemLines.push(`  • … dan ${items.length - 20} lagi item`);
  }

  const paymentLabel = paymentMethod === 'TRANSFER'
    ? (hasReceipt ? 'DuitNow QR (Resit dimuat naik)' : 'DuitNow QR')
    : 'Tunai kepada PIC';

  const lines = [
    header,
    `👤 <b>Nama:</b> ${escapeHtml(fullName)}`
  ];
  if (phone) lines.push(`📞 <b>Telefon:</b> ${escapeHtml(phone)}`);
  if (zoneLine) lines.push(`📍 <b>Zon:</b> ${zoneLine}`);
  if (deliveryMethod) lines.push(`📦 <b>Pengambilan:</b> ${escapeHtml(deliveryMethod)}`);
  if (courier) lines.push(`🚚 <b>Kurier:</b> ${escapeHtml(courier)}`);
  if (shippingAddress) lines.push(`🏠 <b>Alamat:</b> ${escapeHtml(shippingAddress)}`);
  if (shippingNote) lines.push(`📝 <b>Nota:</b> ${escapeHtml(shippingNote)}`);
  lines.push(
    `👕 <b>Tempahan:</b> ${totalPieces} helai`,
    ...itemLines,
    `💰 <b>Jumlah:</b> RM ${escapeHtml(totalRm)}`,
    `💳 <b>Bayaran:</b> ${escapeHtml(paymentLabel)}`
  );
  if (timestamp) lines.push(`🕒 <b>Masa:</b> ${escapeHtml(timestamp)}`);
  lines.push(`🔗 <a href="https://tempahan-baju-stdt.web.app/admin.html">Buka Panel Admin</a>`);

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      })
    });

    const tgJson = await tgRes.json().catch(() => ({}));
    if (!tgRes.ok || !tgJson.ok) {
      console.error('[notify-telegram] Telegram API error:', tgRes.status, tgJson);
      return jsonResponse({ ok: false, error: 'Gagal menghantar mesej ke Telegram.' }, 502, origin);
    }

    if (!isTest) rememberOrderId(orderId);
    return jsonResponse({ ok: true, messageId: tgJson.result?.message_id }, 200, origin);
  } catch (err) {
    console.error('[notify-telegram] Fetch error:', err?.message || err);
    return jsonResponse({ ok: false, error: 'Ralat sambungan ke Telegram.' }, 502, origin);
  }
}
