// Kwitansi otomatis Store YFArch (21 Des 2026).
// GET  /api/receipt?order=YFE-...&token=...          -> JSON kwitansi
// GET  /api/receipt?order=YFE-...&token=...&format=pdf -> unduh PDF
// POST /api/receipt { order_id, email }              -> buka lagi dengan
//      Order ID + email pembelian (halaman /kwitansi tanpa token).
// Kwitansi hanya untuk order LUNAS dan tidak pernah memuat kode aktivasi.
// Token HMAC tidak bisa ditebak dari Order ID; jalur email dibatasi
// percobaannya seperti pemulihan kode.
const crypto = require('crypto');
const lib = require('./_lib');

const GENERIC_ERROR = 'Kwitansi tidak ditemukan. Periksa lagi Order ID dan email pembelianmu, '
  + 'atau buka tautan kwitansi asli dari layar sukses checkout.';
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 10;
const attempts = new Map();

function clientIp(req) {
  const fwd = req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip']);
  if (fwd) return String(fwd).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function allowAttempt(req, now = Date.now()) {
  const key = crypto.createHash('sha256').update(clientIp(req)).digest('hex');
  const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_IP) {
    attempts.set(key, list);
    return false;
  }
  list.push(now);
  attempts.set(key, list);
  if (attempts.size > 5000) {
    for (const [k, v] of attempts) {
      if (!v.some((t) => now - t < WINDOW_MS)) attempts.delete(k);
    }
  }
  return true;
}

function sameText(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function sendReceipt(req, res, order, format) {
  const receipt = lib.buildReceipt(order);
  if (!receipt) {
    // Token/email benar tetapi order belum lunas: katakan apa adanya,
    // jangan pernah menerbitkan kwitansi LUNAS untuk order belum terbayar.
    return res.status(404).json({
      error: 'Order ini belum lunas, jadi kwitansi belum terbit. '
        + 'Selesaikan pembayaran QRIS-nya dulu — kwitansi muncul otomatis sesudah lunas.',
      status: order.status || 'pending',
    });
  }
  if (format === 'pdf') {
    const pdf = lib.receiptPdf(order);
    if (res.setHeader) {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition',
        `attachment; filename="Kwitansi-${receipt.number.replace(/\//g, '-')}.pdf"`);
    }
    res.statusCode = 200;
    return res.end(pdf);
  }
  const links = lib.receiptLinks(order);
  return res.status(200).json({
    ok: true,
    receipt,
    receipt_url: links ? links.url : null,
    download_url: links ? links.download_url : null,
    // Muatan verifikasi untuk QR di halaman kwitansi (sama dengan tanda
    // tersembunyi di PDF); hanya diberikan ke pemegang tautan/email cocok.
    receipt_payload: lib.receiptPayload(order),
  });
}

async function handler(req, res) {
  if (res.setHeader) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url || '/', 'http://localhost');
      const q = req.query || {};
      const orderId = String(q.order || url.searchParams.get('order') || '').trim().toUpperCase();
      const token = String(q.token || url.searchParams.get('token') || '').trim();
      const format = String(q.format || url.searchParams.get('format') || '').trim().toLowerCase();
      if (!/^YFE-[A-Z0-9]+-[A-Z0-9]+$/.test(orderId) || !token) {
        return res.status(400).json({ error: GENERIC_ERROR });
      }
      const order = await lib.getOrder(orderId);
      if (!order || !lib.validReceiptToken(order, token)) {
        return res.status(404).json({ error: GENERIC_ERROR });
      }
      return sendReceipt(req, res, order, format);
    }

    if (req.method === 'POST') {
      const body = await lib.readJsonBody(req);
      const orderId = String(body.order_id || '').trim().toUpperCase();
      const email = String(body.email || '').trim().toLowerCase();
      if (!allowAttempt(req)) {
        return res.status(429).json({
          error: 'Terlalu banyak percobaan. Tunggu ±15 menit, lalu coba lagi.',
        });
      }
      if (!/^YFE-[A-Z0-9]+-[A-Z0-9]+$/.test(orderId)
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: GENERIC_ERROR });
      }
      const order = await lib.getOrder(orderId);
      if (!order || !sameText(String(order.email || '').trim().toLowerCase(), email)) {
        return res.status(404).json({ error: GENERIC_ERROR });
      }
      return sendReceipt(req, res, order, '');
    }

    return res.status(405).json({ error: 'Method tidak diizinkan' });
  } catch (err) {
    console.error('receipt error:', err.message);
    return res.status(502).json({ error: 'Kwitansi gagal diproses. Coba lagi sebentar.' });
  }
}

handler._resetAttempts = () => attempts.clear();
module.exports = handler;
