// POST /api/recover-license { email, machine_id, order_id }
// Pemulihan kode aktivasi plugin YF (EZTexture/EZTheme): kode yang sama ditampilkan lagi
// hanya bila ketiganya persis cocok dengan order yang sudah LUNAS.
// Semua kegagalan memakai pesan generik yang sama — tidak membocorkan
// field mana yang salah, apakah order ada, atau data pembeli lain.
const crypto = require('crypto');
const lib = require('./_lib');

const GENERIC_ERROR = 'Data tidak cocok dengan pembelian yang sudah lunas. '
  + 'Periksa lagi email pembelian, Machine ID, dan Order ID kamu.';

// Rate-limit percobaan per IP (dan per IP+Order ID), jendela 15 menit.
// In-memory per instance serverless — cukup untuk memperlambat tebakan
// massal; kecocokan tiga field persis tetap pengaman utamanya.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 10;
const MAX_PER_ORDER = 5;
const attempts = new Map();

function clientIp(req) {
  const fwd = req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip']);
  if (fwd) return String(fwd).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function bucketKey(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

// Catat percobaan; true bila masih di bawah batas.
function allowAttempt(req, orderId, now = Date.now()) {
  const ip = clientIp(req);
  const keys = [
    { key: `ip:${bucketKey(ip)}`, max: MAX_PER_IP },
    { key: `order:${bucketKey(`${ip}|${orderId}`)}`, max: MAX_PER_ORDER },
  ];
  for (const { key, max } of keys) {
    const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
    if (list.length >= max) {
      attempts.set(key, list);
      return false;
    }
  }
  for (const { key } of keys) {
    const list = (attempts.get(key) || []).filter((t) => now - t < WINDOW_MS);
    list.push(now);
    attempts.set(key, list);
  }
  // Bersihkan sesekali agar Map tidak tumbuh tanpa batas.
  if (attempts.size > 5000) {
    for (const [key, list] of attempts) {
      if (!list.some((t) => now - t < WINDOW_MS)) attempts.delete(key);
    }
  }
  return true;
}

function sameText(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak diizinkan' });
  if (res.setHeader) res.setHeader('Cache-Control', 'no-store');
  try {
    const body = await lib.readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    const machineId = String(body.machine_id || '').trim().toUpperCase();
    const orderId = String(body.order_id || '').trim().toUpperCase();
    const productId = String(body.product || '').trim();

    if (!allowAttempt(req, orderId)) {
      return res.status(429).json({
        error: 'Terlalu banyak percobaan. Tunggu ±15 menit, lalu coba lagi — '
          + 'atau hubungi kami via WhatsApp dengan Order ID kamu.',
      });
    }

    const fail = () => res.status(400).json({ error: GENERIC_ERROR });

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !lib.validMachineId(machineId)
      || !/^YFE-[A-Z0-9]+-[A-Z0-9]+$/.test(orderId)) {
      return fail();
    }
    if (!process.env.LICENSE_SECRET) {
      console.error('recover-license: LICENSE_SECRET belum diset');
      return res.status(503).json({ error: 'Pemulihan kode sedang tidak tersedia. Hubungi kami via WhatsApp.' });
    }

    const order = await lib.getOrder(orderId);
    const licenseItems = order
      ? lib.orderItems(order).filter((item) => item.type === 'license'
        && lib.PRODUCTS[item.id] && (!productId || item.id === productId))
      : [];
    const hasLicenseItem = licenseItems.length > 0;
    const matches = !!order
      && order.status === 'paid'
      && hasLicenseItem
      && sameText(String(order.email || '').trim().toLowerCase(), email)
      && sameText(String(order.machine_id || '').trim().toUpperCase(), machineId)
      && sameText(String(order.id || '').trim().toUpperCase(), orderId);
    if (!matches) return fail();

    // Kode diturunkan dengan cara yang sama seperti penerbitan awal,
    // jadi kode hasil pemulihan identik dengan kode pertama.
    const licenses = licenseItems.map((item) => ({
      product: item.id,
      product_name: lib.PRODUCTS[item.id].name,
      license_key: lib.licenseKey(machineId, process.env.LICENSE_SECRET, item.id),
    }));
    const licenseKey = licenses[0].license_key;
    return res.status(200).json({
      ok: true,
      product: licenses[0].product,
      product_name: licenses[0].product_name,
      licenses,
      machine_id: machineId,
      order_id: orderId,
      license_key: licenseKey,
      note: 'Tempel kode ini di jendela aktivasi plugin. Kode hanya jalan '
        + 'di PC dengan Machine ID tersebut.',
    });
  } catch (err) {
    console.error('recover-license error:', err.message);
    return res.status(502).json({ error: 'Pemulihan kode gagal diproses. Coba lagi sebentar, atau hubungi kami via WhatsApp.' });
  }
}

// Untuk uji lokal: kosongkan penghitung rate-limit.
handler._resetAttempts = () => attempts.clear();
handler._limits = { WINDOW_MS, MAX_PER_IP, MAX_PER_ORDER };

module.exports = handler;
