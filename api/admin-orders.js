// POST /api/admin-orders { action: 'status'|'login'|'logout'|'search', ... }
// Alat cari order KHUSUS OWNER Store YFArch (17 Des 2026): membantu owner
// menemukan order + kode aktivasi pembeli yang kehilangan Order ID.
//
// Keamanan:
// - Kunci owner HANYA dari env STORE_ADMIN_KEY (diisi owner sendiri di
//   Vercel, tidak pernah lewat chat/repo). Env kosong -> alat nonaktif
//   total (503), tidak ada kata sandi bawaan.
// - Perbandingan kunci timing-safe (hash SHA-256 kedua sisi).
// - Sesi cookie HttpOnly + Secure + SameSite=Strict, bertanda tangan
//   HMAC dengan kunci owner, kedaluwarsa 1 jam.
// - Login gagal dibatasi per IP (5x/15 menit -> 429), pesan generik.
// - Kode aktivasi hanya ditampilkan untuk order LUNAS.
const crypto = require('crypto');
const lib = require('./_lib');

const COOKIE_NAME = 'yf_admin';
const SESSION_MS = 60 * 60 * 1000; // 1 jam
const WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILS = 5;
const MAX_RESULTS = 50;
const loginFails = new Map();

function adminKey() {
  return String(process.env.STORE_ADMIN_KEY || '');
}

function clientIp(req) {
  const fwd = req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip']);
  if (fwd) return String(fwd).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function hash(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function sameSecret(a, b) {
  return crypto.timingSafeEqual(hash(a), hash(b));
}

function signSession(exp) {
  return crypto.createHmac('sha256', adminKey()).update(`admin-session.${exp}`).digest('hex');
}

function sessionCookie() {
  const exp = Date.now() + SESSION_MS;
  const value = `${exp}.${signSession(exp)}`;
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MS / 1000}`;
}

function clearCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

function isAuthenticated(req) {
  if (!adminKey()) return false;
  const raw = String((req.headers && req.headers.cookie) || '');
  const part = raw.split(';').map((s) => s.trim())
    .find((s) => s.startsWith(`${COOKIE_NAME}=`));
  if (!part) return false;
  const value = part.slice(COOKIE_NAME.length + 1);
  const [expText, sig] = value.split('.');
  const exp = Number(expText);
  if (!Number.isFinite(exp) || exp <= Date.now() || !sig) return false;
  const expected = Buffer.from(signSession(exp));
  const given = Buffer.from(String(sig));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function loginBlocked(req, now = Date.now()) {
  const key = hash(clientIp(req)).toString('hex');
  const list = (loginFails.get(key) || []).filter((t) => now - t < WINDOW_MS);
  loginFails.set(key, list);
  return list.length >= MAX_LOGIN_FAILS;
}

function recordLoginFail(req, now = Date.now()) {
  const key = hash(clientIp(req)).toString('hex');
  const list = (loginFails.get(key) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  loginFails.set(key, list);
  if (loginFails.size > 5000) {
    for (const [k, v] of loginFails) {
      if (!v.some((t) => now - t < WINDOW_MS)) loginFails.delete(k);
    }
  }
}

function clearLoginFails(req) {
  loginFails.delete(hash(clientIp(req)).toString('hex'));
}

// Bentuk hasil aman untuk owner: tanpa payment_url/qr_string/data internal.
function presentOrder(order) {
  const paid = order.status === 'paid';
  let licenses = [];
  if (paid) {
    if (Array.isArray(order.licenses) && order.licenses.length) {
      licenses = order.licenses.map((l) => ({
        product: l.product, product_name: l.product_name, license_key: l.license_key,
      }));
    } else if (order.license_key) {
      licenses = [{
        product: order.product || lib.PRODUCT.id,
        product_name: order.product_name || lib.PRODUCT.name,
        license_key: order.license_key,
      }];
    } else if (order.machine_id && process.env.LICENSE_SECRET) {
      // Order lunas lama tanpa field lisensi: turunkan cara yang sama.
      licenses = lib.orderItems(order)
        .filter((item) => item.type === 'license')
        .map((item) => ({
          product: item.id,
          product_name: item.name,
          license_key: lib.licenseKey(order.machine_id, process.env.LICENSE_SECRET, item.id),
        }));
    }
  }
  return {
    order_id: order.id,
    created_at: order.created_at || null,
    paid_at: order.paid_at || null,
    name: order.name || '',
    email: order.email || '',
    products: lib.orderItems(order).map((i) => i.name),
    amount: order.amount != null ? order.amount : null,
    payable_amount: order.payable_amount != null ? order.payable_amount : null,
    status: order.status || 'pending',
    machine_id: order.machine_id || null,
    licenses, // kosong kecuali lunas
    // Tautan kwitansi hanya untuk order lunas (bertoken, tanpa kode aktivasi).
    receipt: paid ? lib.receiptLinks(order) : null,
  };
}

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak diizinkan' });
  if (res.setHeader) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  try {
    const body = await lib.readJsonBody(req);
    const action = String(body.action || '');

    if (!adminKey()) {
      return res.status(503).json({
        inactive: true,
        error: 'Alat owner belum aktif: STORE_ADMIN_KEY belum terpasang di server.',
      });
    }

    if (action === 'status') {
      return res.status(200).json({ ok: true, authenticated: isAuthenticated(req) });
    }

    if (action === 'login') {
      if (loginBlocked(req)) {
        return res.status(429).json({
          error: 'Terlalu banyak percobaan login. Tunggu ±15 menit, lalu coba lagi.',
        });
      }
      if (!sameSecret(String(body.key || ''), adminKey())) {
        recordLoginFail(req);
        return res.status(401).json({ error: 'Kunci owner tidak cocok.' });
      }
      clearLoginFails(req);
      if (res.setHeader) res.setHeader('Set-Cookie', sessionCookie());
      return res.status(200).json({ ok: true, authenticated: true });
    }

    if (action === 'logout') {
      if (res.setHeader) res.setHeader('Set-Cookie', clearCookie());
      return res.status(200).json({ ok: true, authenticated: false });
    }

    if (action === 'search') {
      if (!isAuthenticated(req)) {
        return res.status(401).json({ error: 'Silakan login dengan kunci owner dulu.' });
      }
      const q = String(body.q || '').trim().toLowerCase();
      const orders = await lib.listOrders();
      const matched = orders.filter((o) => {
        if (!q) return true;
        const haystack = [o.id, o.email, o.machine_id, o.name]
          .map((v) => String(v || '').toLowerCase());
        return haystack.some((v) => v.includes(q));
      });
      matched.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      return res.status(200).json({
        ok: true,
        total: matched.length,
        orders: matched.slice(0, MAX_RESULTS).map(presentOrder),
      });
    }

    return res.status(400).json({ error: 'Aksi tidak dikenal.' });
  } catch (err) {
    console.error('admin-orders error:', err.message);
    return res.status(502).json({ error: 'Alat owner gagal diproses. Coba lagi sebentar.' });
  }
}

// Untuk uji lokal.
handler._resetAttempts = () => loginFails.clear();
handler._limits = { WINDOW_MS, MAX_LOGIN_FAILS, SESSION_MS };

module.exports = handler;
